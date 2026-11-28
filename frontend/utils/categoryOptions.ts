import type { Category, TransactionType } from '../types';

const expenseGroups = {
  needs: [
    'Moradia', 'Contas Residenciais', 'Mercado / Padaria', 'Transporte Fixo',
    'Combustível / Gasolina', 'Saúde e Farmácia', 'Educação',
    'Impostos Anuais e Seguros', 'Impostos Mensais',
  ],
  wants: [
    'Restaurante / Delivery', 'Transporte App', 'Lazer / Assinaturas',
    'Compras / Vestuário', 'Cuidados Pessoais', 'Cuidados com Pets', 'Viagens',
  ],
  goals: ['Aplicações / Poupança', 'Pagamento de Dívidas'],
};

const expenseGroupKeys = ['needs', 'wants', 'goals'] as const;

export function getCategoryGroups(categories: Category[], type?: TransactionType) {
  const groups = {
    income: [] as Category[],
    needs: [] as Category[],
    wants: [] as Category[],
    goals: [] as Category[],
    other: [] as Category[],
  };

  for (const category of categories) {
    if (category.type === 'TRANSFER' || (type && category.type !== type)) continue;

    if (category.type === 'INCOME') {
      groups.income.push(category);
    } else {
      const group = expenseGroupKeys.find((key) => expenseGroups[key].includes(category.name)) ?? 'other';
      groups[group].push(category);
    }
  }

  return groups;
}
