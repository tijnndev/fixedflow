import test from 'node:test';
import assert from 'node:assert/strict';
import { Purchase, RecurringPayment, VariableSettings } from '../types/payment';
import { fromDateKey, toDayNumber } from './dates';
import {
  carryOverStockCount,
  getDistanceStats,
  getRemainingStock,
  predictNextPurchase,
  predictPurchasesUntil,
} from './prediction';

function variable(settings: Partial<VariableSettings>, amount = 25): RecurringPayment {
  return {
    id: 'p',
    name: 'Test',
    amount,
    frequency: 'variable',
    dueDay: 1,
    startDate: '2026-01-01',
    variable: { leadDays: 0, ...settings },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function purchase(date: string, amount: number, quantity?: number, odometer?: number): Purchase {
  return {
    id: date,
    paymentId: 'p',
    date,
    amount,
    quantity,
    odometer,
    createdAt: `${date}T12:00:00.000Z`,
  };
}

const on = (date: string) => fromDateKey(date);

// Known daily use (supplements)

test('each supplement bottle lasts its size divided by the daily use', () => {
  const daysLeft = (quantity: number, usePerDay: number) =>
    predictNextPurchase(
      variable({ usePerDay }),
      [purchase('2026-01-01', 25, quantity)],
      on('2026-01-01')
    )?.daysLeft;

  assert.equal(daysLeft(120, 2), 60);
  assert.equal(daysLeft(120, 1), 120);
  assert.equal(daysLeft(90, 1), 90);
});

test('the buy date is moved forward by the lead days', () => {
  const payment = variable({ usePerDay: 2, leadDays: 7 });
  const prediction = predictNextPurchase(payment, [purchase('2026-01-01', 25, 120)], on('2026-01-11'));
  assert.deepEqual(prediction, {
    daysLeft: 50,
    buyDate: '2026-02-23', // Runs out on March 2
    shouldBuyNow: false,
    amount: 25,
    usePerDay: 2,
  });
});

test('what is left over is carried over to the next bottle', () => {
  const payment = variable({ usePerDay: 2 });
  const purchases = [purchase('2026-01-01', 25, 120), purchase('2026-02-23', 25, 120)]; // Day 0 and 53
  assert.equal(getRemainingStock(payment, purchases.slice(0, 1), on('2026-02-23')), 14);
  assert.equal(predictNextPurchase(payment, purchases, on('2026-02-23'))?.buyDate, '2026-05-01'); // Day 120
});

test('days without stock are not counted as used', () => {
  const payment = variable({ usePerDay: 1 });
  const purchases = [purchase('2026-01-01', 5, 10), purchase('2026-02-01', 5, 10)];
  assert.equal(predictNextPurchase(payment, purchases, on('2026-02-01'))?.daysLeft, 10);
});

test('a manual count replaces the calculated stock', () => {
  const payment = variable({
    usePerDay: 2,
    stockCount: { date: '2026-01-20', remaining: 100, countedAt: '2026-01-20T10:00:00.000Z' },
  });
  const before = purchase('2026-01-01', 25, 120);
  assert.equal(predictNextPurchase(payment, [before], on('2026-01-20'))?.daysLeft, 50);

  // Bought on the same day, but after counting (12:00)
  const after = purchase('2026-01-20', 25, 120);
  assert.equal(predictNextPurchase(payment, [before, after], on('2026-01-20'))?.daysLeft, 110);
});

test('after a count, the next purchases are predicted from the earlier quantity', () => {
  const payment = variable({
    usePerDay: 1,
    stockCount: { date: '2026-01-01', remaining: 30, countedAt: '2026-01-01T10:00:00.000Z' },
  });
  assert.deepEqual(predictPurchasesUntil(payment, [purchase('2025-12-01', 25, 90)], '2026-07-31', on('2026-01-01')), [
    { date: '2026-01-31', amount: 25, packs: undefined },
    { date: '2026-05-01', amount: 25, packs: undefined },
    { date: '2026-07-30', amount: 25, packs: undefined },
  ]);
});

test('changing the daily use keeps the current stock', () => {
  const previous = variable({ usePerDay: 1 });
  const purchases = [purchase('2026-01-01', 25, 120)];
  const now = on('2026-01-31');
  const stockCount = carryOverStockCount(previous, 2, purchases, now);
  assert.equal(stockCount?.remaining, 90);

  const updated = variable({ usePerDay: 2, stockCount });
  assert.equal(predictNextPurchase(updated, purchases, now)?.daysLeft, 45);
  assert.equal(carryOverStockCount(previous, 1, purchases, now), undefined);
});

test('a date that has passed moves to today', () => {
  const payment = variable({ usePerDay: 1 });
  const purchases = [purchase('2026-01-01', 5, 10)];
  const prediction = predictNextPurchase(payment, purchases, on('2026-01-20'));
  assert.equal(prediction?.daysLeft, 0);
  assert.equal(prediction?.buyDate, '2026-01-20');
  assert.equal(prediction?.shouldBuyNow, true);
  assert.deepEqual(
    predictPurchasesUntil(payment, purchases, '2026-02-01', on('2026-01-20')).map(p => p.date),
    ['2026-01-20', '2026-01-30']
  );
});

test('a use of less than one per day works', () => {
  const payment = variable({ usePerDay: 1 / 3 });
  assert.equal(predictNextPurchase(payment, [purchase('2026-01-01', 5, 30)], on('2026-01-01'))?.daysLeft, 90);
});

test('lead days longer than a pack lasts still end', () => {
  const payment = variable({ usePerDay: 1, leadDays: 10 });
  const dates = predictPurchasesUntil(payment, [purchase('2026-01-01', 5, 3)], '2026-01-31', on('2026-01-01'))
    .map(p => p.date);
  assert.equal(new Set(dates).size, dates.length);
  assert.equal(dates[0], '2026-01-01');
});

// Several packs at once

test('two bottles last twice as long', () => {
  const twoBottles = { ...purchase('2026-01-01', 35, 240), packs: 2 };
  assert.equal(predictNextPurchase(variable({ usePerDay: 2 }), [twoBottles], on('2026-01-01'))?.daysLeft, 120);
});

test('buying two bottles once does not change the expected amount', () => {
  const one = purchase('2026-01-01', 18.5, 120);
  const two = { ...purchase('2026-03-01', 35, 240), packs: 2 };
  const payment = variable({ usePerDay: 2 });

  assert.equal(predictNextPurchase(payment, [one, two], on('2026-03-01'))?.amount, 18.5);

  const twoAgain = { ...purchase('2026-06-01', 36, 240), packs: 2 };
  const [next, afterThat] = predictPurchasesUntil(payment, [one, two, twoAgain], '2027-12-31', on('2026-06-01'));
  assert.equal(next.amount, 36);
  assert.equal(next.packs, 2);
  assert.equal(toDayNumber(afterThat.date) - toDayNumber(next.date), 120);
});

// Learned daily use (fuel)

const FILL_UPS = [
  purchase('2026-11-02', 73.8, 41),
  purchase('2026-11-17', 70.2, 39),
  purchase('2026-12-03', 75.6, 42),
];

test('fuel needs two purchases before it can be predicted', () => {
  const fuel = variable({});
  assert.equal(predictNextPurchase(fuel, [], on('2026-12-18')), null);
  assert.equal(predictNextPurchase(fuel, FILL_UPS.slice(0, 1), on('2026-12-18')), null);
  assert.notEqual(predictNextPurchase(fuel, FILL_UPS.slice(0, 2), on('2026-11-17')), null);
});

test('a small top-up is followed by an earlier prediction', () => {
  // 122 L in 46 days, so the last 20 L lasts 7.5 days
  const purchases = [...FILL_UPS, purchase('2026-12-18', 38, 20)];
  const prediction = predictNextPurchase(variable({}), purchases, on('2026-12-18'));
  assert.equal(prediction?.buyDate, '2026-12-25');
  assert.equal(prediction?.daysLeft, 7);
  assert.equal(prediction?.usePerDay?.toFixed(2), '2.65');
  assert.equal(prediction?.amount, 40 * 1.9); // Typical 40 L at the latest price
});

test('without all quantities the amounts are used', () => {
  const purchases = [purchase('2026-12-01', 60, 40), purchase('2026-12-13', 30)];
  const prediction = predictNextPurchase(variable({}), purchases, on('2026-12-13'));
  assert.equal(prediction?.buyDate, '2026-12-19'); // 5 per day
  assert.equal(prediction?.usePerDay, undefined);
});

test('two purchases on one day count as one', () => {
  const sameDay = [purchase('2026-12-01', 30, 20), purchase('2026-12-01', 30, 20)];
  assert.equal(predictNextPurchase(variable({}), sameDay, on('2026-12-01')), null);
  const prediction = predictNextPurchase(
    variable({}),
    [...sameDay, purchase('2026-12-11', 60, 40)],
    on('2026-12-11')
  );
  assert.equal(prediction?.buyDate, '2026-12-21');
});

test('only recent purchases count', () => {
  const longAgo = purchase('2020-01-01', 50, 40);
  const recent = ['01', '05', '09', '13', '17', '21'].map(day => purchase(`2026-12-${day}`, 60, 40));
  const prediction = predictNextPurchase(variable({}), [longAgo, ...recent], on('2026-12-21'));
  assert.equal(prediction?.usePerDay, 10);
});

test('purchases of another payment are ignored', () => {
  const other = { ...purchase('2026-12-10', 10, 5), paymentId: 'other' };
  assert.equal(predictNextPurchase(variable({}), [FILL_UPS[0], other], on('2026-12-18')), null);
});

// Distance

test('distance stats leave out the last purchase', () => {
  const stats = getDistanceStats([
    purchase('2026-12-01', 72, 40, 10000),
    purchase('2026-12-10', 54, 30),
    purchase('2026-12-20', 70, 38, 11000),
  ]);
  assert.equal(stats?.quantityPer100Km?.toFixed(6), '7.000000');
  assert.equal(stats?.costPerKm.toFixed(6), '0.126000');
});

test('distance stats need two increasing odometer readings', () => {
  assert.equal(getDistanceStats([]), null);
  assert.equal(getDistanceStats([purchase('2026-12-01', 72, 40, 10000)]), null);
  assert.equal(
    getDistanceStats([purchase('2026-12-01', 72, 40, 10000), purchase('2026-12-20', 70, 38, 9000)]),
    null
  );
});
