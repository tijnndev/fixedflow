/**
 * Helpers for calendar dates without a time.
 *
 * A date key is a YYYY-MM-DD string. A day number counts whole days, so
 * day arithmetic isn't affected by time zones or daylight saving time.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Format the local calendar date as YYYY-MM-DD */
export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Local midnight of a date key */
export function fromDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Whole days since 1970-01-01 */
export function toDayNumber(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function fromDayNumber(dayNumber: number): string {
  return new Date(dayNumber * MS_PER_DAY).toISOString().split('T')[0];
}

/** Whether the text is an existing calendar date in YYYY-MM-DD format */
export function isDateKey(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && toDateKey(fromDateKey(text)) === text;
}
