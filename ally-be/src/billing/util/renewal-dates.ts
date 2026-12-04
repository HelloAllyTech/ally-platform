/**
 * FX2 D3: monthly renewal dates. A renewal on day `day` (1-31) of each month falls on the month's
 * last day when the month is shorter (31 → 30 Apr, 28 or 29 Feb), and back on `day` the month after.
 * Dates are `YYYY-MM-DD` strings in UTC, like every billing period.
 */

const lastDayOf = (year: number, month0: number): number =>
  new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

const iso = (year: number, month0: number, day: number): string =>
  new Date(Date.UTC(year, month0, day)).toISOString().slice(0, 10);

/** The renewal day in a given month: `day`, or the month's last day if it has fewer. */
export function renewalDayIn(
  year: number,
  month0: number,
  day: number,
): string {
  return iso(year, month0, Math.min(day, lastDayOf(year, month0)));
}

/** The first renewal date strictly after `after` (a `YYYY-MM-DD` date or a Date). */
export function nextRenewalAfter(day: number, after: string | Date): string {
  const d =
    typeof after === 'string'
      ? new Date(`${after}T00:00:00Z`)
      : new Date(after);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const thisMonth = renewalDayIn(y, m, day);
  const today = iso(y, m, d.getUTCDate());
  if (thisMonth > today) return thisMonth;
  return renewalDayIn(m === 11 ? y + 1 : y, (m + 1) % 12, day);
}

/** The first renewal on or after `from`: what a new renewal is first due on. */
export function firstRenewalFrom(day: number, from: string | Date): string {
  const d =
    typeof from === 'string' ? new Date(`${from}T00:00:00Z`) : new Date(from);
  const today = iso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const thisMonth = renewalDayIn(d.getUTCFullYear(), d.getUTCMonth(), day);
  return thisMonth >= today ? thisMonth : nextRenewalAfter(day, today);
}
