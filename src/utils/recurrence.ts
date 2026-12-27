import { RecurringPayment, PaymentOccurrence, Purchase } from '../types/payment';
import { currencyService } from '../services/currency';
import { fromDateKey, toDateKey } from './dates';
import { predictPurchasesUntil } from './prediction';

/**
 * Recurrence Logic:
 * - Monthly: Payment occurs on the specified day every month
 * - Quarterly: Payment occurs on the specified day every 3 months, starting from startDate month
 * - Yearly: Payment occurs on the specified day once per year, in the same month as startDate
 * - Installments: Payment occurs for 3 consecutive months starting from startDate month
 * - Variable: Has no fixed dates. Occurs on each logged purchase and on the predicted next ones (see prediction.ts)
 * 
 * startDate determines the reference point for quarterly, yearly, and installments payments.
 * For example:
 * - If startDate is 2024-01-15 and frequency is quarterly, payments occur in Jan, Apr, Jul, Oct
 * - If startDate is 2024-03-15 and frequency is quarterly, payments occur in Mar, Jun, Sep, Dec
 * - If startDate is 2024-02-15 and frequency is yearly, payment occurs every year in February
 * - If startDate is 2024-01-15 and frequency is installments, payments occur in Jan, Feb, Mar 2024 only
 */

/**
 * Check if a payment with a fixed schedule should occur in a given month
 */
export function shouldPaymentOccurInMonth(
  payment: RecurringPayment,
  year: number,
  month: number // 0-indexed (0 = January)
): boolean {
  const startDate = new Date(payment.startDate);
  const startYear = startDate.getFullYear();
  const startMonth = startDate.getMonth();

  // Create target date
  const targetDate = new Date(year, month, 1);
  
  // Payment hasn't started yet
  if (targetDate < new Date(startYear, startMonth, 1)) {
    return false;
  }

  if (payment.frequency === 'monthly') {
    return true;
  }

  if (payment.frequency === 'quarterly') {
    // Calculate months since start
    const monthsSinceStart = (year - startYear) * 12 + (month - startMonth);
    return monthsSinceStart >= 0 && monthsSinceStart % 3 === 0;
  }

  if (payment.frequency === 'yearly') {
    return month === startMonth;
  }

  if (payment.frequency === 'installments') {
    // Calculate months since start
    const monthsSinceStart = (year - startYear) * 12 + (month - startMonth);
    // Installments occur for 3 consecutive months starting from startDate
    return monthsSinceStart >= 0 && monthsSinceStart < 3;
  }

  return false;
}

/**
 * Get the logged and predicted purchases of a variable payment for a specific month
 */
function getVariableOccurrencesForMonth(
  payment: RecurringPayment,
  year: number,
  month: number, // 0-indexed (0 = January)
  purchases: Purchase[],
  now: Date
): PaymentOccurrence[] {
  const firstDay = toDateKey(new Date(year, month, 1));
  const lastDay = toDateKey(new Date(year, month + 1, 0));

  const logged = purchases
    .filter(purchase => purchase.paymentId === payment.id)
    .filter(purchase => purchase.date >= firstDay && purchase.date <= lastDay)
    .map(purchase => ({
      payment,
      date: fromDateKey(purchase.date),
      amount: purchase.amount,
      purchase,
    }));

  const predicted = predictPurchasesUntil(payment, purchases, lastDay, now)
    .filter(prediction => prediction.date >= firstDay)
    .map(prediction => ({
      payment,
      date: fromDateKey(prediction.date),
      amount: prediction.amount,
      isPredicted: true,
      predictedPacks: prediction.packs,
    }));

  return [...logged, ...predicted];
}

/**
 * Get all payment occurrences for a specific month
 */
export function getPaymentOccurrencesForMonth(
  payments: RecurringPayment[],
  year: number,
  month: number, // 0-indexed (0 = January)
  purchases: Purchase[],
  now: Date = new Date()
): PaymentOccurrence[] {
  const occurrences: PaymentOccurrence[] = [];

  payments.forEach(payment => {
    if (payment.frequency === 'variable') {
      occurrences.push(...getVariableOccurrencesForMonth(payment, year, month, purchases, now));
    } else if (shouldPaymentOccurInMonth(payment, year, month)) {
      // Ensure the due day is valid for this month
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const actualDay = Math.min(payment.dueDay, daysInMonth);
      
      occurrences.push({
        payment,
        date: new Date(year, month, actualDay),
        amount: payment.amount,
      });
    }
  });

  return occurrences;
}

/**
 * Get all payment occurrences from start up to and including end.
 * The range may span several calendar months (e.g. March 25 - April 24).
 */
export function getPaymentOccurrencesInRange(
  payments: RecurringPayment[],
  start: Date,
  end: Date,
  purchases: Purchase[],
  now: Date = new Date()
): PaymentOccurrence[] {
  const occurrences: PaymentOccurrence[] = [];
  let month = new Date(start.getFullYear(), start.getMonth(), 1);

  while (month <= end) {
    occurrences.push(
      ...getPaymentOccurrencesForMonth(payments, month.getFullYear(), month.getMonth(), purchases, now)
        .filter(occurrence => occurrence.date >= start && occurrence.date <= end)
    );
    month = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  }

  return occurrences;
}

/**
 * Get payment occurrences grouped by day for a specific month
 */
export function getPaymentsByDay(
  payments: RecurringPayment[],
  year: number,
  month: number,
  purchases: Purchase[]
): Map<number, PaymentOccurrence[]> {
  const occurrences = getPaymentOccurrencesForMonth(payments, year, month, purchases);
  const byDay = new Map<number, PaymentOccurrence[]>();

  occurrences.forEach(occurrence => {
    const day = occurrence.date.getDate();
    if (!byDay.has(day)) {
      byDay.set(day, []);
    }
    byDay.get(day)!.push(occurrence);
  });

  return byDay;
}

/**
 * Calculate total amount due for a specific month
 */
export function calculateMonthlyTotal(
  payments: RecurringPayment[],
  year: number,
  month: number,
  purchases: Purchase[]
): number {
  const occurrences = getPaymentOccurrencesForMonth(payments, year, month, purchases);
  return occurrences.reduce((sum, occurrence) => sum + occurrence.amount, 0);
}

/**
 * Calculate total amount due for a specific day
 */
export function calculateDailyTotal(occurrences: PaymentOccurrence[]): number {
  return occurrences.reduce((sum, occurrence) => sum + occurrence.amount, 0);
}

/**
 * Format currency (async - fetches user's selected currency)
 */
export async function formatCurrency(amount: number): Promise<string> {
  return await currencyService.formatCurrency(amount);
}

/**
 * Format currency synchronously with a specific currency
 */
export function formatCurrencySync(amount: number, currencySymbol: string, currencyCode: string): string {
  const symbolAtEnd = ['SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'RON'];
  
  if (symbolAtEnd.includes(currencyCode)) {
    return `${amount.toFixed(2)} ${currencySymbol}`;
  }
  
  return `${currencySymbol}${amount.toFixed(2)}`;
}

/**
 * Get the number of days in a month
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * Get month name
 */
export function getMonthName(month: number): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  return months[month];
}
