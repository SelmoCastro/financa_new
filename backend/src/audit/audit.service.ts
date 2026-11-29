/**
 * Service do domínio de auditoria; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLog, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';

export type AuditAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.register'
  | 'auth.password_change'
  | 'auth.email_verified'
  | 'transaction.create'
  | 'transaction.update'
  | 'transaction.delete'
  | 'account.create'
  | 'account.update'
  | 'account.delete'
  | 'account.balance_change'
  | 'budget.create'
  | 'budget.update'
  | 'budget.delete'
  | 'goal.create'
  | 'goal.update'
  | 'goal.delete'
  | 'credit_card.create'
  | 'credit_card.update'
  | 'credit_card.delete'
  | 'invoice.pay'
  | 'invoice.delete'
  | 'user.update'
  | 'user.delete_account'
  | 'admin.action';

export type AuditSeverity = 'info' | 'warn' | 'critical';

export interface AuditLogInput {
  action: AuditAction | (string & {});
  actorId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  details?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
  severity?: AuditSeverity;
}

type AuditIntegrityFields = Omit<AuditLog, 'actorId' | 'hash'>;

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]]),
    );
  });
}

function eventHash(entry: AuditIntegrityFields): string {
  const fields =
    entry.hashVersion === 1
      ? [
          entry.id,
          entry.action,
          entry.actorIdAtWrite || '',
          entry.targetId || '',
          entry.previousHash || '',
          entry.createdAt.toISOString(),
        ].join('|')
      : stableJson({
          id: entry.id,
          action: entry.action,
          actorIdAtWrite: entry.actorIdAtWrite,
          targetType: entry.targetType,
          targetId: entry.targetId,
          previousState: entry.previousState,
          newState: entry.newState,
          details: entry.details,
          ip: entry.ip,
          userAgent: entry.userAgent,
          severity: entry.severity,
          previousHash: entry.previousHash,
          hashVersion: entry.hashVersion,
          createdAt: entry.createdAt,
        });
  return createHash('sha256').update(fields).digest('hex');
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Log an audit event with hash chain integrity.
   * Each entry links to the previous entry via previousHash,
   * creating a tamper-evident chain for retained entries.
   */
  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(19770621)`;
        const last = await tx.auditLog.findFirst({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { hash: true, createdAt: true },
        });
        const entry: AuditIntegrityFields = {
          id: randomUUID(),
          action: input.action,
          actorIdAtWrite: input.actorId ?? null,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          previousState: (input.previousState as Prisma.JsonValue) ?? null,
          newState: (input.newState as Prisma.JsonValue) ?? null,
          details: (input.details ?? {}) as Prisma.JsonValue,
          ip: input.ip ?? null,
          userAgent: input.userAgent ?? null,
          severity: input.severity ?? 'info',
          previousHash: last?.hash ?? null,
          hashVersion: 2,
          createdAt: new Date(
            Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1),
          ),
        };
        await tx.auditLog.create({
          data: {
            ...entry,
            actorId: input.actorId ?? null,
            previousState:
              (entry.previousState as Prisma.InputJsonValue) ?? Prisma.DbNull,
            newState:
              (entry.newState as Prisma.InputJsonValue) ?? Prisma.DbNull,
            details: entry.details as Prisma.InputJsonValue,
            hash: eventHash(entry),
          },
        });
      });
    } catch (error) {
      // Audit logging must NEVER block the main operation.
      // Log the error but don't throw.
      this.logger.error(
        `Failed to write audit log: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Verify the integrity of the audit log chain.
   * Returns { valid: boolean, brokenAt: string | null }
   * If the chain is broken, brokenAt contains the ID of the first invalid entry.
   */
  async verifyChain(
    batchSize = 1000,
  ): Promise<{ valid: boolean; brokenAt: string | null; checked: number }> {
    return this.prisma.$transaction(
      async (tx) => {
        let previousHash: string | null = null;
        let cursor: string | undefined;
        let checked = 0;
        let brokenAt: string | null = null;
        for (;;) {
          const entries: AuditLog[] = await tx.auditLog.findMany({
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: batchSize,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          });
          for (const { actorId, hash, ...entry } of entries) {
            checked++;
            if (entry.hashVersion === 1 && !entry.actorIdAtWrite)
              entry.actorIdAtWrite = actorId;
            if (
              entry.previousHash !== previousHash ||
              eventHash(entry) !== hash ||
              (entry.hashVersion === 2 &&
                actorId !== null &&
                actorId !== entry.actorIdAtWrite)
            ) {
              brokenAt ??= entry.id;
            }
            previousHash = hash;
          }
          if (entries.length < batchSize) break;
          cursor = entries[entries.length - 1].id;
        }
        return { valid: brokenAt === null, brokenAt, checked };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30000,
      },
    );
  }

  /**
   * Query audit logs with filters.
   */
  async query(filters: {
    actorId?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    severity?: string;
    from?: Date;
    to?: Date;
    limit?: number;
    offset?: number;
  }) {
    const where: Record<string, unknown> = {};

    if (filters.actorId) where.actorId = filters.actorId;
    if (filters.action) where.action = filters.action;
    if (filters.targetType) where.targetType = filters.targetType;
    if (filters.targetId) where.targetId = filters.targetId;
    if (filters.severity) where.severity = filters.severity;
    if (filters.from || filters.to) {
      where.createdAt = {
        ...(filters.from && { gte: filters.from }),
        ...(filters.to && { lte: filters.to }),
      };
    }

    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filters.limit || 50,
        skip: filters.offset || 0,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { logs, total };
  }
}
