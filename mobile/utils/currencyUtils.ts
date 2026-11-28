/** Formata um valor já expresso em unidades monetárias. */
export function formatCurrencyAmount(value: number | string, locale = 'pt-BR'): string {
    if (value === '') return '';
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '';

    return amount.toLocaleString(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

/** Cada dígito representa um centavo. Em pt-BR, 14590 vira 145,90. */
export function formatCurrencyInput(value: string, locale = 'pt-BR'): string {
    const digits = value.replace(/\D/g, '');
    const amount = Number(digits) / 100;
    // Permite apagar o último dígito de um valor com a máscara ativa.
    if (!digits || (amount === 0 && digits.length < 3 && /[.,]/.test(value))) return '';
    return formatCurrencyAmount(amount, locale);
}

export const parseCurrencyToNumber = (value: string) => {
    if (!value) return 0;
    const normalized = value.trim().replace(/\s/g, '');
    if (!normalized || normalized.startsWith('enc:') || normalized === 'NaN' || normalized === 'null' || normalized === 'undefined') {
        return 0;
    }

    const lastComma = normalized.lastIndexOf(',');
    const lastDot = normalized.lastIndexOf('.');

    if (lastComma >= 0 && lastDot >= 0) {
        const decimalSeparator = lastComma > lastDot ? ',' : '.';
        const thousandsSeparator = decimalSeparator === ',' ? '.' : ',';
        return Number(normalized.replaceAll(thousandsSeparator, '').replace(decimalSeparator, '.')) || 0;
    }

    if (lastComma >= 0) {
        const suffixLength = normalized.length - lastComma - 1;
        return Number(suffixLength === 3 ? normalized.replaceAll(',', '') : normalized.replace(',', '.')) || 0;
    }

    if (lastDot >= 0) {
        const suffixLength = normalized.length - lastDot - 1;
        return Number(suffixLength === 3 ? normalized.replaceAll('.', '') : normalized) || 0;
    }

    return Number(normalized) || 0;
};
