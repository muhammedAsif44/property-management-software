/**
 * Calendar-day helpers for `YYYY-MM-DD` strings.
 * All arithmetic is done in UTC so a day is never lost or gained by the local offset.
 */

export function addDaysISO(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Days from `from` up to, but not including, `to`. */
export function eachDayISO(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d < to; d = addDaysISO(d, 1)) days.push(d);
  return days;
}

/** The calendar day on the user's clock (not the UTC day). */
export function todayISO(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function formatDayISO(date: string, options: Intl.DateTimeFormatOptions, locale = 'en-IN'): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
}
