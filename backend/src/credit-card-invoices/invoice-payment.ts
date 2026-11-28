import type { Prisma } from '@prisma/client';

export const INVOICE_PAYMENT_PREFIX = 'Pagamento fatura';

export const invoicePaymentFilter = {
  invoiceId: { not: null },
  creditCardId: null,
  description: { startsWith: INVOICE_PAYMENT_PREFIX },
} satisfies Prisma.TransactionWhereInput;

export function isInvoicePayment(transaction: {
  invoiceId: string | null;
  creditCardId: string | null;
  description: string;
}): boolean {
  return Boolean(
    transaction.invoiceId &&
    !transaction.creditCardId &&
    transaction.description.startsWith(INVOICE_PAYMENT_PREFIX),
  );
}
