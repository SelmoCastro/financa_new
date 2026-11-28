/**
 * Arquivo de apoio da camada de views; define tipos, hooks ou utilitários usados pelas telas principais.
 */
export interface InstallFormData {
  description: string;
  totalAmount: string;
  installmentCount: string;
  entryAmount: string;
  dueDay: string;
  accountId: string;
  categoryId: string;
}

export interface InstallmentPreview {
  entry: number;
  perMonth: number;
  count: number;
  total: number;
}

export interface MonthlySummaryItem {
  description: string;
  amount: number;
  cardName: string;
  installmentNumber: number;
}

export interface MonthlySummaryGroup {
  key: string;
  month: number;
  year: number;
  total: number;
  items: MonthlySummaryItem[];
}
