import type { Prisma } from '@prisma/client';

export function notificationMonth(date: Date) {
  return {
    gte: new Date(date.getFullYear(), date.getMonth(), 1),
    lt: new Date(date.getFullYear(), date.getMonth() + 1, 1),
  };
}

export async function lockNotificationOccurrence(
  tx: Prisma.TransactionClient,
  type: string,
  id: string,
  monthStart?: Date,
) {
  const occurrence = monthStart ? `${id}:${monthStart.toISOString()}` : id;
  await tx.$queryRaw`
    SELECT 1 FROM pg_advisory_xact_lock(hashtext(${type}), hashtext(${occurrence}))
  `;
}
