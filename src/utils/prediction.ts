import { Purchase, RecurringPayment, StockCount, VariableSettings } from '../types/payment';
import { fromDayNumber, toDateKey, toDayNumber } from './dates';

/**
 * Prediction Logic for variable payments:
 *
 *   days left = quantity / use per day
 *
 * - Known daily use (supplements): the stock is tracked from the purchases and
 *   the last manual count. What's left over when you buy again is carried over.
 *   The next purchase is expected to be the number of packs you usually buy.
 * - Learned daily use (fuel): everything bought before the last purchase has been
 *   used up between the first and the last purchase, which gives the use per day.
 *   The last purchase then lasts for its own quantity, so a small top-up is
 *   followed by an earlier prediction. This assumes you buy again at roughly
 *   the same level each time.
 *
 * Predictions are never stored. They're recalculated from the purchases.
 */

/** Only recent purchases count, so a change in use is picked up */
const RECENT_PURCHASES = 6;

export const MIN_PURCHASES_TO_LEARN = 2;

export interface Prediction {
  daysLeft: number; // Until it has run out
  buyDate: string; // YYYY-MM-DD, never before today
  shouldBuyNow: boolean;
  amount: number;
  usePerDay?: number; // Missing when learned from amounts only
}

export interface PredictedPurchase {
  date: string; // YYYY-MM-DD
  amount: number;
  packs?: number;
}

interface Forecast {
  runOutDay: number; // Day number, can be a fraction
  daysPerPurchase?: number;
  amount: number;
  packs?: number;
  usePerDay?: number;
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** The whole day in which a fractional day falls, ignoring floating point noise */
function wholeDay(day: number): number {
  return Math.floor(day + 1e-6);
}

export function sortPurchases(purchases: Purchase[]): Purchase[] {
  return [...purchases].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
  );
}

/** Two purchases on one day are used up as if they were one */
function mergeSameDay(sorted: Purchase[]): Purchase[] {
  const merged: Purchase[] = [];
  sorted.forEach(purchase => {
    const previous = merged[merged.length - 1];
    if (previous?.date !== purchase.date) {
      merged.push(purchase);
      return;
    }
    merged[merged.length - 1] = {
      ...previous,
      amount: previous.amount + purchase.amount,
      quantity: previous.quantity && purchase.quantity
        ? previous.quantity + purchase.quantity
        : undefined,
    };
  });
  return merged;
}

function getTypicalQuantity(recent: Purchase[]): number | undefined {
  return median(recent.flatMap(purchase => (purchase.quantity ? [purchase.quantity] : [])));
}

/** Typical quantity x the latest price for a quantity of 1 */
function predictAmount(
  payment: RecurringPayment,
  recent: Purchase[],
  typicalQuantity?: number
): number {
  const latestWithQuantity = [...recent].reverse().find(purchase => purchase.quantity);
  if (latestWithQuantity && typicalQuantity) {
    return (latestWithQuantity.amount / latestWithQuantity.quantity!) * typicalQuantity;
  }
  return median(recent.map(purchase => purchase.amount)) ?? payment.amount;
}

export function getPacks(purchase: Purchase): number {
  return purchase.packs ?? 1;
}

/**
 * The last purchase with the usual number of packs. An average would predict
 * one and a half pack when you sometimes buy two.
 */
function getTypicalPurchase(recent: Purchase[]): Purchase | undefined {
  const withQuantity = recent.filter(purchase => purchase.quantity);
  const packs = withQuantity.map(getPacks).sort((a, b) => a - b);
  const usualPacks = packs[Math.floor((packs.length - 1) / 2)];
  return withQuantity.reverse().find(purchase => getPacks(purchase) === usualPacks);
}

function isIncludedInCount(purchase: Purchase, count: StockCount): boolean {
  return purchase.date === count.date
    ? purchase.createdAt <= count.countedAt
    : purchase.date < count.date;
}

function getStockRunOutDay(
  settings: VariableSettings,
  usePerDay: number,
  sorted: Purchase[]
): number | undefined {
  const { stockCount } = settings;
  let runOutDay = stockCount && toDayNumber(stockCount.date) + stockCount.remaining / usePerDay;

  sorted.forEach(purchase => {
    if (stockCount && isIncludedInCount(purchase, stockCount)) return;
    const day = toDayNumber(purchase.date);
    const quantity = purchase.quantity ?? 0;
    runOutDay = Math.max(runOutDay ?? day, day) + quantity / usePerDay;
  });

  return runOutDay;
}

function forecastKnownUse(
  payment: RecurringPayment,
  settings: VariableSettings,
  usePerDay: number,
  sorted: Purchase[]
): Forecast | null {
  const runOutDay = getStockRunOutDay(settings, usePerDay, sorted);
  if (runOutDay === undefined) return null;

  const recent = sorted.slice(-RECENT_PURCHASES);
  const typical = getTypicalPurchase(recent);
  return {
    runOutDay,
    daysPerPurchase: typical && typical.quantity! / usePerDay,
    amount: typical?.amount ?? predictAmount(payment, recent),
    packs: typical?.packs,
    usePerDay,
  };
}

function forecastLearnedUse(payment: RecurringPayment, sorted: Purchase[]): Forecast | null {
  const recent = mergeSameDay(sorted).slice(-RECENT_PURCHASES);
  if (recent.length < MIN_PURCHASES_TO_LEARN) return null;

  // Without all quantities, use the amounts paid as the measure of what was used
  const hasQuantities = recent.every(purchase => purchase.quantity);
  const measures = recent.map(purchase => (hasQuantities ? purchase.quantity! : purchase.amount));
  const last = measures[measures.length - 1];

  const firstDay = toDayNumber(recent[0].date);
  const lastDay = toDayNumber(recent[recent.length - 1].date);
  const measurePerDay = sum(measures.slice(0, -1)) / (lastDay - firstDay);

  return {
    runOutDay: lastDay + last / measurePerDay,
    daysPerPurchase: median(measures)! / measurePerDay,
    amount: predictAmount(payment, recent, getTypicalQuantity(recent)),
    usePerDay: hasQuantities ? measurePerDay : undefined,
  };
}

function getForecast(payment: RecurringPayment, purchases: Purchase[]): Forecast | null {
  const settings = payment.variable;
  if (payment.frequency !== 'variable' || !settings) return null;

  const sorted = sortPurchases(purchases.filter(purchase => purchase.paymentId === payment.id));
  return settings.usePerDay
    ? forecastKnownUse(payment, settings, settings.usePerDay, sorted)
    : forecastLearnedUse(payment, sorted);
}

/**
 * Predict the next purchase, or null when there isn't enough data yet
 */
export function predictNextPurchase(
  payment: RecurringPayment,
  purchases: Purchase[],
  now: Date = new Date()
): Prediction | null {
  const forecast = getForecast(payment, purchases);
  if (!forecast) return null;

  const today = toDayNumber(toDateKey(now));
  const runOutDay = wholeDay(forecast.runOutDay);
  const buyDay = runOutDay - payment.variable!.leadDays;
  return {
    daysLeft: Math.max(0, runOutDay - today),
    buyDate: fromDayNumber(Math.max(buyDay, today)),
    shouldBuyNow: buyDay <= today,
    amount: forecast.amount,
    usePerDay: forecast.usePerDay,
  };
}

/**
 * Predict all purchases from today up to and including the end date
 */
export function predictPurchasesUntil(
  payment: RecurringPayment,
  purchases: Purchase[],
  endDate: string,
  now: Date = new Date()
): PredictedPurchase[] {
  const forecast = getForecast(payment, purchases);
  if (!forecast) return [];

  const { leadDays } = payment.variable!;
  const endDay = toDayNumber(endDate);
  const predicted: PredictedPurchase[] = [];

  let runOutDay = forecast.runOutDay;
  let buyDay = Math.max(wholeDay(runOutDay) - leadDays, toDayNumber(toDateKey(now)));
  while (buyDay <= endDay) {
    predicted.push({ date: fromDayNumber(buyDay), amount: forecast.amount, packs: forecast.packs });
    if (!forecast.daysPerPurchase) break;
    runOutDay = Math.max(runOutDay, buyDay) + forecast.daysPerPurchase;
    buyDay = Math.max(wholeDay(runOutDay) - leadDays, buyDay + 1);
  }
  return predicted;
}

/**
 * How much is left today, or undefined when the daily use isn't known
 */
export function getRemainingStock(
  payment: RecurringPayment,
  purchases: Purchase[],
  now: Date = new Date()
): number | undefined {
  const usePerDay = payment.variable?.usePerDay;
  const forecast = usePerDay ? getForecast(payment, purchases) : null;
  if (!usePerDay || !forecast) return undefined;
  return Math.max(0, forecast.runOutDay - toDayNumber(toDateKey(now))) * usePerDay;
}

/**
 * The stock count to save when the settings of a payment change.
 *
 * The stock is calculated with the daily use. Without a new count, changing it
 * from 1 to 2 per day would also change what was used before today.
 */
export function carryOverStockCount(
  previous: RecurringPayment,
  usePerDay: number | undefined,
  purchases: Purchase[],
  now: Date = new Date()
): StockCount | undefined {
  if (!usePerDay) return undefined;
  if (previous.variable?.usePerDay === usePerDay) return previous.variable.stockCount;

  const remaining = getRemainingStock(previous, purchases, now);
  return remaining === undefined
    ? undefined
    : { date: toDateKey(now), remaining, countedAt: now.toISOString() };
}

export interface DistanceStats {
  quantityPer100Km?: number;
  costPerKm: number;
}

/**
 * Use and cost per distance. The last purchase isn't counted, because
 * you haven't driven on it yet.
 */
export function getDistanceStats(purchases: Purchase[]): DistanceStats | null {
  const sorted = sortPurchases(purchases);
  const first = sorted.findIndex(purchase => purchase.odometer);
  const last = sorted.length - 1 - [...sorted].reverse().findIndex(purchase => purchase.odometer);
  if (first === -1 || first === last) return null;

  const km = sorted[last].odometer! - sorted[first].odometer!;
  if (km <= 0) return null;

  const used = sorted.slice(first, last);
  return {
    quantityPer100Km: used.every(purchase => purchase.quantity)
      ? (sum(used.map(purchase => purchase.quantity!)) / km) * 100
      : undefined,
    costPerKm: sum(used.map(purchase => purchase.amount)) / km,
  };
}
