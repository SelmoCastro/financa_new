import React from 'react';
import { useLanguage } from '../context/LanguageContext';
import type { Category, TransactionType } from '../types';
import { getCategoryEmoji } from '../utils/categoryIcons';
import { getCategoryGroups } from '../utils/categoryOptions';

const groupKeys = ['income', 'needs', 'wants', 'goals', 'other'] as const;

export function CategoryOptions({ categories, type }: {
  categories: Category[];
  type?: TransactionType;
}) {
  const { t } = useLanguage();
  const groups = getCategoryGroups(categories, type);
  const labels = {
    income: t('budgets.incomeGroup'),
    needs: t('budgets.needsGroup'),
    wants: t('budgets.wantsGroup'),
    goals: t('budgets.goalsGroup'),
    other: t('categories.otherGroup'),
  };

  return <>{groupKeys.map((key) => groups[key].length > 0 && (
    <optgroup key={key} label={labels[key]} className="dark:bg-slate-900">
      {groups[key].map((category) => (
        <option key={category.id} value={category.id}>
          {getCategoryEmoji(category.icon)} {category.name}
        </option>
      ))}
    </optgroup>
  ))}</>;
}
