/** Formata um valor já expresso em unidades monetárias. */
export function formatCurrencyAmount(value: number | string, locale: string): string {
  if (value === '') return '';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '';

  return amount.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Cada dígito representa um centavo. Em pt-BR, 14590 vira 145,90. */
export function formatCurrencyInput(value: string, locale: string): string {
  const digits = value.replace(/\D/g, '');
  const amount = Number(digits) / 100;
  // Permite apagar o último dígito de um valor com a máscara ativa.
  if (!digits || (amount === 0 && digits.length < 3 && /[.,]/.test(value))) return '';
  return formatCurrencyAmount(amount, locale);
}
