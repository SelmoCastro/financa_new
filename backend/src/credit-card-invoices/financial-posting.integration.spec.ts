import { randomUUID } from 'node:crypto';
import { CreditCardInvoiceService } from './credit-card-invoices.service';
import { GoalsService } from '../goals/goals.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { EncryptionService } from '../common/services/encryption.service';
import {
  decryptAmount,
  encryptAmount,
} from '../common/services/balance-helper';
import { SubscriptionService } from '../subscription/subscription.service';

describe('Financial posting with PostgreSQL', () => {
  const prisma = new PrismaService({
    datasources: { db: { url: process.env.DATABASE_URL_TEST } },
  });
  const encryption = new EncryptionService();
  const subscriptions = new SubscriptionService(prisma);
  const invoices = new CreditCardInvoiceService(prisma, encryption);
  const notifications = new NotificationsService(prisma, encryption, invoices);
  const goals = new GoalsService(prisma, subscriptions, encryption);
  let userId: string;

  beforeAll(() => {
    const previousKey = process.env.ENCRYPTION_KEY;
    const previousKeys = process.env.ENCRYPTION_KEYS;
    delete process.env.ENCRYPTION_KEYS;
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
    try {
      encryption.onModuleInit();
    } finally {
      if (previousKey !== undefined) process.env.ENCRYPTION_KEY = previousKey;
      else delete process.env.ENCRYPTION_KEY;
      if (previousKeys !== undefined)
        process.env.ENCRYPTION_KEYS = previousKeys;
    }
  });

  beforeEach(async () => {
    userId = randomUUID();
    await prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@example.com`,
        emailHash: userId,
        password: 'fixture',
      },
    });
    await prisma.subscription.create({ data: { userId, plan: 'premium' } });
  });

  afterEach(() => prisma.user.deleteMany({ where: { id: userId } }));
  afterAll(() => prisma.$disconnect());

  async function createAccount() {
    return prisma.account.create({
      data: {
        name: 'Conta',
        type: 'CHECKING',
        balance: encryptAmount(100, encryption),
        userId,
      },
    });
  }

  it('records concurrent partial invoice payments without losing a payment', async () => {
    const account = await createAccount();
    const card = await prisma.creditCard.create({
      data: {
        name: 'Cartão',
        limit: '1000',
        closingDay: 20,
        dueDay: 28,
        userId,
      },
    });
    const invoice = await prisma.creditCardInvoice.create({
      data: {
        creditCardId: card.id,
        referenceMonth: 1,
        referenceYear: 2026,
        closingDate: new Date('2026-01-20'),
        dueDate: new Date('2026-01-28'),
        totalAmount: encryptAmount(40, encryption),
        userId,
      },
    });

    await Promise.all([
      invoices.payInvoice(
        invoice.id,
        { accountId: account.id, amount: 20 },
        userId,
      ),
      invoices.payInvoice(
        invoice.id,
        { accountId: account.id, amount: 20 },
        userId,
      ),
    ]);

    const stored = await prisma.creditCardInvoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    expect(stored.isPaid).toBe(true);
    expect(decryptAmount(stored.paidAmount, encryption)).toBe(40);
    const balance = await prisma.account.findUniqueOrThrow({
      where: { id: account.id },
    });
    expect(decryptAmount(balance.balance, encryption)).toBe(60);
    await expect(
      invoices.payInvoice(invoice.id, { accountId: account.id }, userId),
    ).rejects.toThrow('Esta fatura já está paga');
  });

  it('applies concurrent deposits to the same encrypted goal', async () => {
    const goal = await goals.create(
      { title: 'Reserva', targetAmount: 500, currentAmount: 100 },
      userId,
    );

    await Promise.all([
      goals.deposit(goal.id, 25.1, userId),
      goals.deposit(goal.id, 12.24, userId),
    ]);

    const stored = await prisma.goal.findUniqueOrThrow({
      where: { id: goal.id },
    });
    expect(stored.currentAmount).toMatch(/^enc:/);
    expect(decryptAmount(stored.currentAmount, encryption)).toBe(137.34);
  });

  it('emits and posts a recurring expense once even with repeated confirmations', async () => {
    const account = await createAccount();
    const occurrence = {
      key: 'recurringTransactionId' as const,
      id: randomUUID(),
    };
    const data = {
      title: 'Conta recorrente',
      message: 'Vence hoje',
      type: 'ACTION_RECURRING',
      actionType: 'CONFIRM_PAYMENT',
      actionMeta: {
        recurringTransactionId: occurrence.id,
        amount: 44.5,
        description: 'Serviço',
        transactionType: 'EXPENSE',
        accountId: account.id,
      },
    };
    const date = new Date();
    const emitted = await Promise.all([
      notifications.createMonthlyAction(userId, data, occurrence, date),
      notifications.createMonthlyAction(userId, data, occurrence, date),
    ]);
    expect(emitted.filter(Boolean)).toHaveLength(1);
    const notice = emitted.find(Boolean)!;
    const legacyDuplicate = await notifications.create(userId, data);

    await Promise.all([
      notifications.handleAction(notice.id, 'confirm', userId),
      notifications.handleAction(notice.id, 'confirm', userId),
      notifications.handleAction(legacyDuplicate.id, 'confirm', userId),
    ]);

    const posted = await prisma.transaction.findMany({ where: { userId } });
    expect(posted).toHaveLength(1);
    const balance = await prisma.account.findUniqueOrThrow({
      where: { id: account.id },
    });
    expect(decryptAmount(balance.balance, encryption)).toBe(55.5);
  });
});
