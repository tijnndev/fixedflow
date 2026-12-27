import test from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../i18n/en';
import { nl } from '../i18n/nl';
import { Purchase, RecurringPayment, VariableSettings } from '../types/payment';
import { toDateKey } from './dates';
import { parseDecimal } from './input';
import { describePacks, describeQuantity, describeVariablePayment, fillTemplate } from './variableText';

const english = { t: en, language: 'en' as const, formatCurrency: (amount: number) => `€${amount.toFixed(2)}` };
const dutch = { ...english, t: nl, language: 'nl' as const };

function variable(settings: Partial<VariableSettings>): RecurringPayment {
  return {
    id: 'p',
    name: 'Test',
    amount: 60,
    frequency: 'variable',
    dueDay: 1,
    startDate: '2026-01-01',
    variable: { leadDays: 0, ...settings },
    createdAt: '',
    updatedAt: '',
  };
}

function daysAgo(days: number, purchase: Partial<Purchase>): Purchase {
  const now = new Date();
  const date = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  return { id: date, paymentId: 'p', date, amount: 60, createdAt: '', ...purchase };
}

test('says what is needed when there is no prediction yet', () => {
  const details = (payment: RecurringPayment, purchases: Purchase[]) =>
    describeVariablePayment(payment, purchases, english).details[0];

  assert.equal(details(variable({}), []), en.variable.needTwoPurchases);
  assert.equal(details(variable({}), [daysAgo(3, {})]), en.variable.needOnePurchase);
  // Two purchases on one day don't tell how fast it's used
  assert.equal(details(variable({}), [daysAgo(3, {}), daysAgo(3, {})]), en.variable.needOnePurchase);
  assert.equal(details(variable({ usePerDay: 1 }), []), en.variable.needStock);
});

test('describes stock, use and distance', () => {
  const fuel = variable({ trackKm: true });
  const purchases = [
    daysAgo(20, { quantity: 40, amount: 70, odometer: 1000 }),
    daysAgo(5, { quantity: 39, amount: 78, odometer: 1600 }),
  ];
  // 40 L in 15 days, so 39 L lasts 14.6 days
  const { amount, details } = describeVariablePayment(fuel, purchases, dutch);
  assert.equal(amount, 79); // Typical 39.5 L at the latest price of 2.00
  assert.match(details[0], /^Nog 9 dagen • kopen rond \d+ \S+$/);
  assert.equal(details[1], 'Ongeveer 2,7 per dag');
  assert.equal(details[2], '6,7 per 100 km • €0.12/km');
});

test('templates keep currency symbols as they are', () => {
  assert.equal(fillTemplate('{name} (~{amount})', { name: 'Fuel', amount: '$&62' }), 'Fuel (~$&62)');
});

test('numbers can be typed with a comma or a dot', () => {
  assert.equal(parseDecimal('41,5'), 41.5);
  assert.equal(parseDecimal(' 41.5 '), 41.5);
  assert.equal(parseDecimal('0'), 0);
  for (const invalid of ['', '-1', '12 L', '1.234,50', 'abc']) {
    assert.ok(isNaN(parseDecimal(invalid)), invalid);
  }
});

test('describes several packs', () => {
  const input = { quantity: '120', packs: 2, odometer: '', date: '2026-01-10' };
  assert.equal(
    describePacks(input, '35', 2, dutch),
    '240 in totaal • €17.50 per verpakking • genoeg voor 120 dagen'
  );
  assert.equal(describePacks({ ...input, packs: 1 }, '18,50', 2, dutch), 'genoeg voor 60 dagen');
  assert.equal(describePacks({ ...input, quantity: '' }, '', NaN, dutch), undefined);
  assert.equal(describeQuantity(daysAgo(1, { quantity: 240, packs: 2 }), dutch), 'Hoeveelheid: 2 × 120');
});
