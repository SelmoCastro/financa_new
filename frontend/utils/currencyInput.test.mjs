import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFlexibleCurrency } from './currency.ts';
import { formatCurrencyAmount, formatCurrencyInput } from './currencyInput.ts';

test('masks digits as cents while typing and allows clearing all digits', () => {
  let text = '';
  for (const digit of '14590') text = formatCurrencyInput(text + digit, 'pt-BR');
  assert.equal(text, '145,90');
  for (let index = 0; index < 5; index += 1) {
    text = formatCurrencyInput(text.slice(0, -1), 'pt-BR');
  }
  assert.equal(text, '');
  assert.equal(formatCurrencyInput('0', 'pt-BR'), '0,00');
});

test('localized masked amounts preserve cents and thousands in numeric payloads', () => {
  for (const [locale, expected] of [['pt-BR', '1.459,90'], ['en-US', '1,459.90']]) {
    assert.equal(formatCurrencyInput('145990', locale), expected);
    assert.equal(formatCurrencyInput(expected, locale), expected);
    assert.equal(parseFlexibleCurrency(expected), 1459.90);
    assert.equal(formatCurrencyAmount('1459.90', locale), expected);
  }
  assert.equal(formatCurrencyAmount(0.29, 'pt-BR'), '0,29');
  assert.equal(formatCurrencyAmount('', 'pt-BR'), '');
});
