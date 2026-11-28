import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCategoryGroups } from './categoryOptions.ts';

const categories = [
  { id: 'income', name: 'Venda de artesanato', type: 'INCOME' },
  { id: 'custom', name: 'Material de artesanato', type: 'EXPENSE' },
  { id: 'market', name: 'Mercado / Padaria', type: 'EXPENSE' },
  { id: 'travel', name: 'Viagens', type: 'EXPENSE' },
  { id: 'debt', name: 'Pagamento de Dívidas', type: 'EXPENSE' },
  { id: 'same-name', name: 'Viagens', type: 'INCOME' },
  { id: 'transfer', name: 'Transferência', type: 'TRANSFER' },
];

const ids = (categories) => categories.map(({ id }) => id);

test('offers existing and custom expense categories without mixing in income', () => {
  const groups = getCategoryGroups(categories, 'EXPENSE');

  assert.deepEqual(ids(groups.needs), ['market']);
  assert.deepEqual(ids(groups.wants), ['travel']);
  assert.deepEqual(ids(groups.goals), ['debt']);
  assert.deepEqual(ids(groups.other), ['custom']);
  assert.deepEqual(groups.income, []);
});

test('offers custom income categories, even when a name also exists as an expense', () => {
  const groups = getCategoryGroups(categories, 'INCOME');

  assert.deepEqual(ids(groups.income), ['income', 'same-name']);
  assert.deepEqual(Object.values(groups).flatMap(ids), ['income', 'same-name']);
});

test('offers both types in the budget picker and omits transfer categories', () => {
  const groups = getCategoryGroups(categories);

  assert.deepEqual(Object.values(groups).flatMap(ids), [
    'income', 'same-name', 'market', 'travel', 'debt', 'custom',
  ]);
  assert.deepEqual(Object.values(getCategoryGroups(categories, 'TRANSFER')).flat(), []);
});
