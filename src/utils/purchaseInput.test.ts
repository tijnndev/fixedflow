import test from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../i18n/en';
import { Purchase } from '../types/payment';
import { toDateKey } from './dates';
import { emptyPurchaseInput, parsePurchaseInput, toPurchaseInput } from './purchaseInput';

const input = { quantity: '41,5', packs: 1, odometer: '', date: '2026-01-10' };
const options = { needsQuantity: false, others: [], t: en };

function reading(date: string, odometer: number): Purchase {
  return { id: date, paymentId: 'p', date, amount: 60, odometer, createdAt: '' };
}

test('the start date can be in the past, but not in the future', () => {
  const now = new Date();
  const tomorrow = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  assert.deepEqual(parsePurchaseInput(input, options), { date: '2026-01-10', quantity: 41.5, packs: undefined, odometer: undefined });
  assert.equal(parsePurchaseInput({ ...input, date: tomorrow }, options), en.validation.dateInvalid);
  assert.equal(parsePurchaseInput({ ...input, date: '2026-02-30' }, options), en.validation.dateInvalid);
  assert.equal(emptyPurchaseInput().date, toDateKey(now));
});

test('the quantity is only required for a known daily use', () => {
  const empty = { ...input, quantity: '' };
  assert.equal(parsePurchaseInput(empty, { ...options, needsQuantity: true }), en.validation.quantityInvalid);
  assert.deepEqual(parsePurchaseInput(empty, options), { date: '2026-01-10', quantity: undefined, packs: undefined, odometer: undefined });
  assert.equal(parsePurchaseInput({ ...input, quantity: '0' }, options), en.validation.quantityInvalid);
});

test('the odometer has to fit between the other readings', () => {
  const others = [reading('2026-01-01', 1000), reading('2026-01-20', 2000)];
  const parse = (odometer: string) => parsePurchaseInput({ ...input, odometer }, { ...options, others });
  assert.deepEqual(parse('1500'), { date: '2026-01-10', quantity: 41.5, packs: undefined, odometer: 1500 });
  assert.equal(parse('900'), en.validation.odometerInvalid);
  assert.equal(parse('2100'), en.validation.odometerInvalid);
});

test('the quantity is entered per pack and saved in total', () => {
  const values = parsePurchaseInput({ ...input, quantity: '120', packs: 2 }, options);
  assert.deepEqual(values, { date: '2026-01-10', quantity: 240, packs: 2, odometer: undefined });

  const purchase = { ...reading('2026-01-10', 0), quantity: 240, packs: 2 };
  assert.deepEqual(
    [toPurchaseInput(purchase, true).quantity, toPurchaseInput(purchase, true).packs],
    ['120', 2]
  );
  assert.equal(toPurchaseInput(purchase, false).quantity, '240');
});
