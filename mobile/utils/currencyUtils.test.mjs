import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCurrencyAmount, formatCurrencyInput, parseCurrencyToNumber } from './currencyUtils.ts';

test('masks digits as cents while typing and allows clearing all digits', () => {
  let text = '';
  for (const digit of '14590') text = formatCurrencyInput(text + digit);
  assert.equal(text, '145,90');
  for (let index = 0; index < 5; index += 1) {
    text = formatCurrencyInput(text.slice(0, -1));
  }
  assert.equal(text, '');
  assert.equal(formatCurrencyInput('0'), '0,00');
});

test('localized masked amounts preserve cents and thousands in numeric payloads', () => {
  for (const [locale, expected] of [['pt-BR', '1.459,90'], ['en-US', '1,459.90']]) {
    assert.equal(formatCurrencyInput('145990', locale), expected);
    assert.equal(formatCurrencyInput(expected, locale), expected);
    assert.equal(parseCurrencyToNumber(expected), 1459.90);
    assert.equal(formatCurrencyAmount('1459.90', locale), expected);
  }
  assert.equal(formatCurrencyAmount(0.29), '0,29');
  assert.equal(formatCurrencyAmount(''), '');
});
