import { Language, TranslationKeys } from '../i18n';
import { PaymentOccurrence, Purchase, RecurringPayment } from '../types/payment';
import { fromDateKey } from './dates';
import { parseDecimal } from './input';
import {
  getDistanceStats,
  getPacks,
  MIN_PURCHASES_TO_LEARN,
  Prediction,
  predictNextPurchase,
} from './prediction';
import { PurchaseInput } from './purchaseInput';

const LOCALES: Record<Language, string> = {
  en: 'en-GB',
  nl: 'nl-NL',
  fr: 'fr-FR',
  de: 'de-DE',
};

/** Everything needed to turn a variable payment into text */
export interface TextContext {
  t: TranslationKeys;
  language: Language;
  formatCurrency: (amount: number) => string;
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key) => values[key] ?? placeholder);
}

export function formatQuantity(quantity: number, language: Language, maxDecimals = 2): string {
  return quantity.toLocaleString(LOCALES[language], { maximumFractionDigits: maxDecimals });
}

/** e.g. "Quantity: 41" or "Quantity: 2 × 120" */
export function describeQuantity(purchase: Purchase, { t, language }: TextContext): string | undefined {
  if (!purchase.quantity) return undefined;
  const packs = getPacks(purchase);
  const perPack = formatQuantity(purchase.quantity / packs, language);
  return `${t.variable.quantity}: ${packs > 1 ? `${packs} × ` : ''}${perPack}`;
}

/** e.g. "€35.00 • Quantity: 2 × 120" */
export function describePurchase(purchase: Purchase, context: TextContext): string {
  return [
    context.formatCurrency(purchase.amount),
    describeQuantity(purchase, context),
    purchase.odometer && `${formatQuantity(purchase.odometer, context.language)} km`,
  ].filter(Boolean).join(' • ');
}

/** e.g. "240 in total • €17.50 per pack • enough for 120 days", as far as it's filled in */
export function describePacks(
  input: PurchaseInput,
  amount: string,
  usePerDay: number | undefined,
  { t, language, formatCurrency }: TextContext
): string | undefined {
  const total = parseDecimal(input.quantity) * input.packs;
  const pricePerPack = parseDecimal(amount) / input.packs;
  const days = usePerDay ? Math.floor(total / usePerDay + 1e-6) : NaN;

  const parts = [
    input.packs > 1 && total > 0
      && fillTemplate(t.variable.totalQuantity, { quantity: formatQuantity(total, language) }),
    input.packs > 1 && pricePerPack > 0
      && fillTemplate(t.variable.pricePerPack, { amount: formatCurrency(pricePerPack) }),
    days > 0 && fillTemplate(t.variable.enoughForDays, { days: String(days) }),
  ];
  return parts.filter(Boolean).join(' • ') || undefined;
}

export function formatShortDate(dateKey: string, language: Language, withYear = false): string {
  return fromDateKey(dateKey).toLocaleDateString(LOCALES[language], {
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
  });
}

/** e.g. "34 days left • buy around 23 Jan" */
function describePrediction(prediction: Prediction, { t, language }: TextContext): string {
  const { daysLeft, buyDate, shouldBuyNow } = prediction;
  const left = daysLeft === 0
    ? t.variable.usedUp
    : daysLeft === 1
    ? t.variable.oneDayLeft
    : fillTemplate(t.variable.daysLeft, { days: String(daysLeft) });
  const buy = shouldBuyNow
    ? t.variable.buyNow
    : fillTemplate(t.variable.buyAround, {
        date: formatShortDate(buyDate, language, daysLeft > 180),
      });
  return `${left} • ${buy}`;
}

function describeMissingData(payment: RecurringPayment, purchases: Purchase[], { t }: TextContext): string {
  if (payment.variable?.usePerDay) return t.variable.needStock;
  const purchaseDays = new Set(purchases.map(purchase => purchase.date)).size;
  return purchaseDays === MIN_PURCHASES_TO_LEARN - 1
    ? t.variable.needOnePurchase
    : t.variable.needTwoPurchases;
}

/**
 * The amount and detail lines on the card of a variable payment
 */
export function describeVariablePayment(
  payment: RecurringPayment,
  allPurchases: Purchase[],
  context: TextContext
): { amount: number; details: string[] } {
  const { t, language, formatCurrency } = context;
  const purchases = allPurchases.filter(purchase => purchase.paymentId === payment.id);
  const prediction = predictNextPurchase(payment, purchases);

  const details = [
    prediction
      ? describePrediction(prediction, context)
      : describeMissingData(payment, purchases, context),
  ];

  const knownUse = payment.variable?.usePerDay;
  const usePerDay = knownUse ?? prediction?.usePerDay;
  if (usePerDay) {
    details.push(fillTemplate(knownUse ? t.variable.perDay : t.variable.aboutPerDay, {
      quantity: formatQuantity(usePerDay, language, knownUse ? 2 : 1),
    }));
  }

  const distance = payment.variable?.trackKm ? getDistanceStats(purchases) : null;
  if (distance) {
    const cost = fillTemplate(t.variable.perKm, { amount: formatCurrency(distance.costPerKm) });
    details.push(distance.quantityPer100Km === undefined
      ? cost
      : `${fillTemplate(t.variable.per100Km, {
          quantity: formatQuantity(distance.quantityPer100Km, language, 1),
        })} • ${cost}`);
  }

  return { amount: prediction?.amount ?? payment.amount, details };
}

/** The detail line of a logged or predicted purchase in the agenda */
export function describeVariableOccurrence(
  { purchase, predictedPacks = 1 }: PaymentOccurrence,
  context: TextContext
): string {
  const { t } = context;
  if (!purchase) {
    return predictedPacks > 1
      ? `${t.variable.predicted} • ${t.variable.packs}: ${predictedPacks}`
      : t.variable.predicted;
  }
  return [t.variable.purchase, describeQuantity(purchase, context)].filter(Boolean).join(' • ');
}
