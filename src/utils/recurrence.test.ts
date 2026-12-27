import test from 'node:test';
import assert from 'node:assert/strict';
import { Purchase, RecurringPayment } from '../types/payment';
import { monthPeriodService } from '../services/monthPeriod';
import { getPaymentOccurrencesForMonth, getPaymentOccurrencesInRange } from './recurrence';
import { toDateKey } from './dates';

const MARCH = 2;

function monthly(dueDay: number): RecurringPayment {
  return {
    id: `due-${dueDay}`,
    name: `Due ${dueDay}`,
    amount: 10,
    frequency: 'monthly',
    dueDay,
    startDate: '2026-01-01',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function datesInPeriod(dueDays: number[], year: number, month: number, startDay: number): string[] {
  const { start, end } = monthPeriodService.getPeriodRange(year, month, startDay);
  return getPaymentOccurrencesInRange(dueDays.map(monthly), start, end, [])
    .map(occurrence => toDateKey(occurrence.date))
    .sort();
}

test('a period that starts on the 25th includes payments due in the next month', () => {
  assert.deepEqual(datesInPeriod([1, 10, 24, 25, 28], 2026, MARCH, 25), [
    '2026-03-25',
    '2026-03-28',
    '2026-04-01',
    '2026-04-10',
    '2026-04-24',
  ]);
});

test('a period that starts on the 1st is the calendar month', () => {
  assert.deepEqual(datesInPeriod([1, 15, 31], 2026, MARCH, 1), [
    '2026-03-01',
    '2026-03-15',
    '2026-03-31',
  ]);
});

test('a period can run into the next year', () => {
  assert.deepEqual(datesInPeriod([10, 28], 2026, 11, 25), ['2026-12-28', '2027-01-10']);
});

test('periods never overlap, also when a month is shorter than the start day', () => {
  for (const startDay of [1, 15, 28, 29, 30, 31]) {
    for (let month = 0; month < 24; month++) {
      const { end } = monthPeriodService.getPeriodRange(2026, month, startDay);
      const next = monthPeriodService.getPeriodRange(2026, month + 1, startDay);
      const dayAfterEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
      assert.equal(toDateKey(dayAfterEnd), toDateKey(next.start));
    }
  }
});

test('a variable payment occurs on its purchases and on the predicted next ones', () => {
  const vitamins: RecurringPayment = {
    ...monthly(1),
    id: 'vitamins',
    frequency: 'variable',
    variable: { unit: 'capsules', usePerDay: 1, packSize: 20, leadDays: 0 },
  };
  const purchases: Purchase[] = [
    { id: '1', paymentId: 'vitamins', date: '2026-03-02', amount: 8, quantity: 20, createdAt: '' },
    { id: '2', paymentId: 'other', date: '2026-03-03', amount: 99, createdAt: '' },
  ];
  const now = new Date(2026, MARCH, 10);

  const inMonth = (month: number) =>
    getPaymentOccurrencesForMonth([vitamins], 2026, month, purchases, now).map(occurrence => [
      toDateKey(occurrence.date),
      occurrence.amount,
      occurrence.isPredicted ? 'predicted' : occurrence.purchase?.id,
    ]);

  assert.deepEqual(inMonth(MARCH), [
    ['2026-03-02', 8, '1'],
    ['2026-03-22', 8, 'predicted'],
  ]);
  assert.deepEqual(inMonth(MARCH + 1), [
    ['2026-04-11', 8, 'predicted'],
  ]);
  assert.deepEqual(inMonth(MARCH - 1), []);
});
