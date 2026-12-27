import { TranslationKeys } from '../i18n';
import { Purchase, PurchaseData } from '../types/payment';
import { isDateKey, toDateKey } from './dates';
import { parseDecimal } from './input';

/** The typed text of a purchase, apart from the amount */
export interface PurchaseInput {
  quantity: string; // Per pack
  packs: number;
  odometer: string;
  date: string;
}

export function emptyPurchaseInput(quantity = ''): PurchaseInput {
  return { quantity, packs: 1, odometer: '', date: toDateKey(new Date()) };
}

/** What was typed for an existing purchase */
export function toPurchaseInput(purchase: Purchase, hasPacks: boolean): PurchaseInput {
  const packs = hasPacks ? purchase.packs ?? 1 : 1;
  return {
    quantity: purchase.quantity ? String(purchase.quantity / packs) : '',
    packs,
    odometer: purchase.odometer?.toString() ?? '',
    date: purchase.date,
  };
}

/** Whether the odometer reading fits between those of earlier and later purchases */
function isOdometerInOrder(date: string, odometer: number, others: Purchase[]): boolean {
  return others.every(other =>
    !other.odometer
    || other.date === date
    || (other.date < date ? other.odometer < odometer : other.odometer > odometer)
  );
}

/**
 * The entered values, or the message of what's invalid
 */
export function parsePurchaseInput(
  input: PurchaseInput,
  { needsQuantity, others, t }: { needsQuantity: boolean; others: Purchase[]; t: TranslationKeys }
): Omit<PurchaseData, 'amount'> | string {
  const quantity = input.quantity.trim() || needsQuantity ? parseDecimal(input.quantity) : undefined;
  if (quantity !== undefined && !(quantity > 0)) return t.validation.quantityInvalid;

  const date = input.date.trim();
  if (!isDateKey(date) || date > toDateKey(new Date())) return t.validation.dateInvalid;

  const odometer = input.odometer.trim() ? parseDecimal(input.odometer) : undefined;
  if (odometer !== undefined && !(odometer > 0 && isOdometerInOrder(date, odometer, others))) {
    return t.validation.odometerInvalid;
  }

  return {
    date,
    quantity: quantity && quantity * input.packs,
    packs: input.packs > 1 ? input.packs : undefined,
    odometer,
  };
}
