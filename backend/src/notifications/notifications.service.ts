/**
 * Service do domínio de notificações; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreditCardInvoiceService } from '../credit-card-invoices/credit-card-invoices.service';
import { lockNotificationOccurrence, notificationMonth } from './notification-occurrence';
import { PrismaService } from '../prisma/prisma.service';
import { EncryptionService } from '../common/services/encryption.service';
import {
  encryptAmount,
  decryptAmount,
  atomicBalanceUpdate,
} from '../common/services/balance-helper';

type NotificationActionMeta = {
  invoiceId?: string;
  accountId?: string;
  amount?: number;
  description?: string;
  transactionType?: 'INCOME' | 'EXPENSE';
  categoryId?: string | null;
  creditCardId?: string | null;
  currentInstallment?: number | null;
  installmentCount?: number | null;
  installmentId?: string;
  recurringTransactionId?: string;
};

type NotificationCreateData = {
  title: string;
  message: string;
  type: string;
  metadata?: Prisma.InputJsonObject | null;
  actionType?: string;
  actionMeta?: Prisma.InputJsonObject | null;
};

@Injectable()
export class NotificationsService {
  constructor(
    private prisma: PrismaService,
    private encryption: EncryptionService,
    private invoices: CreditCardInvoiceService,
  ) {}

  async create(userId: string, data: NotificationCreateData, tx: Prisma.TransactionClient = this.prisma) {
    return tx.notification.create({
      data: {
        userId,
        title: data.title,
        message: data.message,
        type: data.type,
        metadata: data.metadata ? structuredClone(data.metadata) : {},
        actionType: data.actionType,
        actionMeta: data.actionMeta
          ? structuredClone(data.actionMeta)
          : undefined,
      },
    });
  }

  async createMonthlyAction(
    userId: string,
    data: NotificationCreateData,
    source: { key: 'recurringTransactionId' | 'installmentId'; id: string },
    date: Date,
  ) {
    const month = notificationMonth(date);
    return this.prisma.$transaction(async (tx) => {
      await lockNotificationOccurrence(tx, data.type, source.id, month.gte);
      const existing = await tx.notification.findFirst({
        where: {
          userId,
          type: data.type,
          createdAt: month,
          actionMeta: { path: [source.key], equals: source.id },
        },
        select: { id: true },
      });
      return existing ? null : this.create(userId, data, tx);
    });
  }

  async findAll(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markAsRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  async countUnread(userId: string) {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  private parseActionMeta(
    actionMeta: Prisma.JsonValue | null | undefined,
  ): NotificationActionMeta {
    if (
      !actionMeta ||
      typeof actionMeta !== 'object' ||
      Array.isArray(actionMeta)
    ) {
      return {};
    }

    const meta = actionMeta as Record<string, unknown>;

    return {
      invoiceId: this.getString(meta.invoiceId),
      accountId: this.getString(meta.accountId),
      amount: this.getNumber(meta.amount),
      description: this.getString(meta.description),
      transactionType: this.getTransactionType(meta.transactionType),
      categoryId: this.getNullableString(meta.categoryId),
      creditCardId: this.getNullableString(meta.creditCardId),
      currentInstallment: this.getNullableNumber(meta.currentInstallment),
      installmentCount: this.getNullableNumber(meta.installmentCount),
      installmentId: this.getString(meta.installmentId),
      recurringTransactionId: this.getString(meta.recurringTransactionId),
    };
  }

  private getString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
  }

  private getNullableString(value: unknown): string | null | undefined {
    if (value === null) {
      return null;
    }

    return typeof value === 'string' ? value : undefined;
  }

  private getNumber(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value)
      ? value
      : undefined;
  }

  private getNullableNumber(value: unknown): number | null | undefined {
    if (value === null) {
      return null;
    }

    return typeof value === 'number' && Number.isFinite(value)
      ? value
      : undefined;
  }

  private getTransactionType(value: unknown): 'INCOME' | 'EXPENSE' | undefined {
    return value === 'INCOME' || value === 'EXPENSE' ? value : undefined;
  }

  /**
   * Processa ação do usuário em notificação interativa.
   * - confirm: cria transação + atualiza saldo + incrementa parcela (se aplicável)
   * - confirm (ACTION_INVOICE_DUE): paga a fatura debitando da conta vinculada
   * - postpone: apenas marca como lida
   */
  async handleAction(id: string, action: string, userId: string) {
    const where = { id, userId };
    const notification = await this.prisma.notification.findFirst({ where });
    if (!notification) throw new NotFoundException('Notificação não encontrada');

    const meta = this.parseActionMeta(notification.actionMeta);
    if (action === 'postpone') {
      await this.prisma.notification.updateMany({ where, data: { isRead: true } });
      return { success: true, postponed: true, message: `"${meta.description}" adiado.` };
    }

    if (action !== 'confirm' || !['ACTION_INVOICE_DUE', 'ACTION_RECURRING', 'ACTION_INSTALLMENT'].includes(notification.type)) {
      throw new BadRequestException('Ação não suportada para este tipo de notificação');
    }

    const source = meta.recurringTransactionId
      ? { key: 'recurringTransactionId', id: meta.recurringTransactionId }
      : meta.installmentId
        ? { key: 'installmentId', id: meta.installmentId }
        : undefined;
    const month = notificationMonth(notification.createdAt);

    return this.prisma.$transaction(async (tx) => {
      await lockNotificationOccurrence(tx, notification.type, source?.id ?? id, source ? month.gte : undefined);
      const previousConfirmation = await tx.notification.findFirst({
        where: {
          userId,
          type: notification.type,
          metadata: { path: ['confirmed'], equals: true },
          ...(source
            ? { createdAt: month, actionMeta: { path: [source.key], equals: source.id } }
            : { id }),
        },
        select: { id: true },
      });
      if (previousConfirmation) {
        await tx.notification.updateMany({ where, data: { isRead: true } });
        return { success: true, alreadyConfirmed: true, message: 'Este lançamento já foi confirmado.' };
      }

      let result: { transactionId: string; message: string; invoiceId?: string };
      if (notification.type === 'ACTION_INVOICE_DUE') {
        const { invoiceId, accountId } = meta;
        if (!invoiceId || !accountId) throw new BadRequestException('Dados da fatura incompletos');
        const payment = await this.invoices.payInvoiceInTransaction(tx, invoiceId, { accountId }, userId);
        result = {
          invoiceId,
          transactionId: payment.transactionId,
          message: `Fatura paga com sucesso! R$ ${payment.amount.toFixed(2)} debitado da conta.`,
        };
      } else {
        result = await this.confirmTransaction(tx, meta, userId);
      }

      const existingMetadata = notification.metadata;
      const metadata = existingMetadata && typeof existingMetadata === 'object' && !Array.isArray(existingMetadata)
        ? (existingMetadata as Prisma.InputJsonObject)
        : {};
      await tx.notification.updateMany({
        where,
        data: { isRead: true, metadata: { ...metadata, confirmed: true } },
      });
      return { success: true, ...result };
    });
  }

  private async confirmTransaction(
    tx: Prisma.TransactionClient,
    meta: NotificationActionMeta,
    userId: string,
  ) {
    const type = meta.transactionType ?? 'EXPENSE';
    const amount = meta.amount;
    if (amount === undefined || amount <= 0 || !meta.description) {
      throw new BadRequestException('Dados do lançamento indisponíveis');
    }

    const accountId = type === 'EXPENSE' && meta.creditCardId ? null : meta.accountId;
    if (accountId) {
      const [account] = await tx.$queryRaw<{ balance: string }[]>`
        SELECT balance FROM "Account"
        WHERE id = ${accountId} AND "userId" = ${userId} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (!account) throw new BadRequestException('Conta não encontrada');
      if (type === 'EXPENSE' && decryptAmount(account.balance, this.encryption) < amount) {
        throw new BadRequestException('Saldo insuficiente para esta operação');
      }
      await atomicBalanceUpdate(tx, accountId, userId, type === 'INCOME' ? amount : -amount, this.encryption);
    }

    const transaction = await tx.transaction.create({
      data: {
        description: meta.description,
        amount: encryptAmount(amount, this.encryption),
        date: new Date(),
        type,
        categoryId: meta.categoryId ?? null,
        accountId: accountId ?? null,
        creditCardId: meta.creditCardId ?? null,
        userId,
        isFixed: true,
        currentInstallment: meta.currentInstallment ?? null,
        installmentCount: meta.installmentCount ?? null,
      },
    });

    if (meta.installmentId) {
      const installment = await tx.creditCardInstallment.findFirst({
        where: { id: meta.installmentId, userId },
      });
      if (installment) {
        const next = installment.currentInstallment + 1;
        await tx.creditCardInstallment.updateMany({
          where: { id: installment.id, userId },
          data: { currentInstallment: next, isActive: next < installment.installmentCount },
        });
      }
    }

    return {
      transactionId: transaction.id,
      message: `Transação "${meta.description}" lançada com sucesso!`,
    };
  }
}
