import { BadRequestException } from '@nestjs/common';
import { TransactionsImportService } from './transactions-import.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { AuditService } from '../audit/audit.service';
import { EncryptionService } from '../common/services/encryption.service';

type TransactionRow = {
  id: string;
  userId: string;
  fitId?: string | null;
  accountId?: string | null;
  amount: string;
  type: string;
  description: string;
  deletedAt: null;
  date: Date;
};

type TransactionWhere = {
  fitId?: { in?: string[] };
  userId?: string;
  deletedAt?: null;
};

type AccountWhere = {
  id?: { in?: string[] };
};

type TxLike = {
  $queryRaw: jest.Mock;
  transaction: {
    findMany: jest.Mock;
    createManyAndReturn: jest.Mock;
  };
  account: {
    findMany: jest.Mock;
    update: jest.Mock;
  };
  category: {
    findMany: jest.Mock;
  };
  creditCard: {
    findMany: jest.Mock;
  };
  importedFitId: {
    upsert: jest.Mock;
  };
};

function createServiceScenario({ skipFitIdLookup = false } = {}) {
  const persistedTransactions: TransactionRow[] = [];
  const accountState = {
    balance: 1000,
  };
  let lastTx: TxLike | undefined;

  const prismaMock = {
    $transaction: jest.fn((callback: (tx: TxLike) => Promise<unknown>) => {
      const tx: TxLike = {
        $queryRaw: jest.fn(() => [
          {
            id: 'account-1',
            userId: 'user-1',
            balance: String(accountState.balance),
          },
        ]),
        transaction: {
          findMany: jest.fn(({ where }: { where?: TransactionWhere }) => {
            if (skipFitIdLookup) return [];
            const fitIds = where?.fitId?.in;
            if (!fitIds || fitIds.length === 0) return [];
            return persistedTransactions
              .filter(
                (row) =>
                  (where.userId === undefined || row.userId === where.userId) &&
                  row.deletedAt === null &&
                  row.fitId !== null &&
                  row.fitId !== undefined &&
                  fitIds.includes(row.fitId),
              )
              .map((row) => ({ fitId: row.fitId }));
          }),
          createManyAndReturn: jest.fn(
            ({ data }: { data: TransactionRow[] }) => {
              const inserted: TransactionRow[] = [];
              for (const row of data) {
                const duplicate =
                  row.fitId &&
                  persistedTransactions.some(
                    (existing) =>
                      existing.userId === row.userId &&
                      existing.fitId === row.fitId &&
                      existing.deletedAt === null,
                  );
                if (duplicate) continue;
                const persisted = {
                  id: `tx-${persistedTransactions.length + 1}`,
                  userId: row.userId,
                  fitId: row.fitId ?? null,
                  accountId: row.accountId ?? null,
                  amount: row.amount,
                  type: row.type,
                  description: row.description,
                  deletedAt: null,
                  date: row.date,
                };
                persistedTransactions.push(persisted);
                inserted.push(persisted);
              }
              return inserted;
            },
          ),
        },
        account: {
          findMany: jest.fn(({ where }: { where?: AccountWhere }) => {
            const ids = where?.id?.in ?? [];
            return ids.includes('account-1')
              ? [{ id: 'account-1', balance: String(accountState.balance) }]
              : [];
          }),
          update: jest.fn(
            ({ data }: { data: { balance: string | number } }) => {
              accountState.balance = Number(data.balance);
              return { id: 'account-1', balance: data.balance };
            },
          ),
        },
        category: {
          findMany: jest.fn(() => []),
        },
        creditCard: {
          findMany: jest.fn(() => []),
        },
        importedFitId: {
          upsert: jest.fn(
            ({ create }: { create: { fitId: string } }) => create,
          ),
        },
      };

      lastTx = tx;
      return callback(tx);
    }),
    category: {
      findMany: jest.fn(() => []),
    },
    transaction: {
      findMany: jest.fn((): TransactionRow[] => []),
    },
    importedFitId: {
      findMany: jest.fn(() => []),
    },
    account: {
      findMany: jest.fn(({ where }: { where?: AccountWhere }) => {
        const ids = where?.id?.in ?? [];
        return ids.includes('account-1') ? [{ id: 'account-1' }] : [];
      }),
    },
    creditCard: {
      findMany: jest.fn(),
    },
  };

  const service = new TransactionsImportService(
    prismaMock as unknown as PrismaService,
    { classifyTransactions: jest.fn(() => ({})) } as unknown as AiService,
    { log: jest.fn() } as unknown as AuditService,
    {
      isEnabled: jest.fn(() => false),
      encryptDecimal: jest.fn((value: number | string) => String(value)),
      decryptDecimal: jest.fn((value: string) => value),
    } as unknown as EncryptionService,
    {
      reserveAiRequest: jest.fn().mockResolvedValue(true),
    } as unknown as SubscriptionService,
  );

  return {
    service,
    prismaMock,
    persistedTransactions,
    accountState,
    lastTx: () => lastTx,
  };
}

describe('TransactionsImportService.confirmImport', () => {
  it('deduplica transações com o mesmo fitId antes de calcular o saldo', async () => {
    const { service, accountState, lastTx } = createServiceScenario();

    const result = await service.confirmImport(
      [
        {
          fitId: 'fit-dup-1',
          accountId: 'account-1',
          amount: 100,
          date: '2026-08-01T12:00:00.000Z',
          description: 'Compra duplicada A',
          type: 'EXPENSE',
        },
        {
          fitId: 'fit-dup-1',
          accountId: 'account-1',
          amount: 100,
          date: '2026-08-01T12:05:00.000Z',
          description: 'Compra duplicada B',
          type: 'EXPENSE',
        },
        {
          accountId: 'account-1',
          amount: 20,
          date: '2026-08-01T13:00:00.000Z',
          description: 'Lançamento sem fitId',
          type: 'INCOME',
        },
      ],
      'user-1',
    );

    expect(result).toEqual({ importedCount: 2 });
    expect(accountState.balance).toBe(920);
    const tx = lastTx();
    expect(tx).toBeDefined();
    if (!tx) throw new Error('missing transaction context');
    expect(tx.transaction.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(tx.importedFitId.upsert).toHaveBeenCalledTimes(1);
  });

  it('não reimporta um fitId já persistido em uma nova confirmação', async () => {
    const { service, accountState } = createServiceScenario();
    const payload = [
      {
        fitId: 'fit-reimport-1',
        accountId: 'account-1',
        amount: 50,
        date: '2026-08-02T12:00:00.000Z',
        description: 'Lançamento único',
        type: 'EXPENSE',
      },
    ];

    const first = await service.confirmImport(payload, 'user-1');
    const afterFirstImport = accountState.balance;

    const second = await service.confirmImport(payload, 'user-1');

    expect(first).toEqual({ importedCount: 1 });
    expect(second).toEqual({ importedCount: 0 });
    expect(afterFirstImport).toBe(950);
    expect(accountState.balance).toBe(950);
  });

  it('atualiza saldo e histórico só para as linhas aceitas pelo banco', async () => {
    const { service, accountState, persistedTransactions, lastTx } =
      createServiceScenario({ skipFitIdLookup: true });
    const expense = {
      fitId: 'already-inserted',
      accountId: 'account-1',
      amount: 50,
      date: '2026-08-02T12:00:00.000Z',
      description: 'Compra',
      type: 'EXPENSE',
    };
    await service.confirmImport([expense], 'user-1');

    const result = await service.confirmImport(
      [expense, { ...expense, fitId: 'new-expense', amount: 20 }],
      'user-1',
    );

    expect(result).toEqual({ importedCount: 1 });
    expect(persistedTransactions).toHaveLength(2);
    expect(accountState.balance).toBe(930);
    expect(lastTx()?.importedFitId.upsert).toHaveBeenCalledTimes(1);
    expect(lastTx()?.importedFitId.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { fitId: 'new-expense', userId: 'user-1', status: 'ACCEPTED' },
      }),
    );
  });

  it('rejeita importação com saldo negativo projetado', async () => {
    const { service } = createServiceScenario();

    await expect(
      service.confirmImport(
        [
          {
            fitId: 'fit-negative-1',
            accountId: 'account-1',
            amount: 1500,
            date: '2026-08-03T12:00:00.000Z',
            description: 'Despesa alta',
            type: 'EXPENSE',
          },
        ],
        'user-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('TransactionsImportService.validateImport', () => {
  const expense = {
    accountId: 'account-1',
    amount: 50,
    date: '2026-08-02T12:00:00.000Z',
    description: 'Compra',
    type: 'EXPENSE',
  };

  it('compara duplicatas por dia, destino e tipo', async () => {
    const { service, prismaMock } = createServiceScenario();
    prismaMock.transaction.findMany.mockReturnValue([
      {
        ...expense,
        id: 'tx-1',
        userId: 'user-1',
        deletedAt: null,
        amount: '50',
        date: new Date('2026-08-02T02:00:00.000Z'),
      },
    ]);

    const result = await service.validateImport(
      [
        { ...expense, accountId: 'account-2' },
        { ...expense, creditCardId: 'card-1' },
        { ...expense, type: 'INCOME' },
        { ...expense, description: 'Compra semelhante' },
        expense,
      ],
      'user-1',
    );

    expect(result.skippedCount).toBe(1);
    expect(result.preview?.map((entry) => entry.isFuzzyDuplicate)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(prismaMock.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-1',
          deletedAt: null,
          date: {
            gte: new Date('2026-08-02T00:00:00.000Z'),
            lte: new Date('2026-08-02T23:59:59.999Z'),
          },
        },
      }),
    );
  });

  it('mantém aplicação e resgate na prévia e filtra linhas de saldo', async () => {
    const { service } = createServiceScenario();
    const result = await service.validateImport(
      [
        { ...expense, description: 'APLICACAO CDB' },
        { ...expense, description: 'RESGATE AUTOMATICO', type: 'INCOME' },
        { ...expense, description: 'SALDO ANTERIOR' },
      ],
      'user-1',
    );

    expect(result.preview?.map((entry) => entry.description)).toEqual([
      'APLICACAO CDB',
      'RESGATE AUTOMATICO',
    ]);
  });
});
