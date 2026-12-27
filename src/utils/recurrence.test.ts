import test from 'node:test';
import assert from 'node:assert/strict';
import { RecurringPayment } from '../types/payment';
import { monthPeriodService } from '../services/monthPeriod';
import { getPaymentOccurrencesInRange } from './recurrence';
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
  return getPaymentOccurrencesInRange(dueDays.map(monthly), start, end)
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
