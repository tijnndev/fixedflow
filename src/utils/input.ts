/**
 * Parse a number typed by the user, with a comma or dot as decimal separator.
 * Returns NaN when the text isn't a number.
 */
export function parseDecimal(text: string): number {
  const normalized = text.trim().replace(',', '.');
  return /^\d*\.?\d+$/.test(normalized) ? parseFloat(normalized) : NaN;
}
