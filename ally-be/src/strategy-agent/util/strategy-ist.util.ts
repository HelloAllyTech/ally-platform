import { STRATEGY_IST_OFFSET_MS } from '../constants/strategy-agent.constants';

const ist = (now: Date) => new Date(now.getTime() + STRATEGY_IST_OFFSET_MS);

/** The first instant (UTC) of the IST calendar month containing `now`. */
export function istMonthStart(now: Date = new Date()): Date {
  const local = ist(now);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) -
      STRATEGY_IST_OFFSET_MS,
  );
}

/** The first instant (UTC) of the next IST calendar month. */
export function istNextMonthStart(now: Date = new Date()): Date {
  const local = ist(now);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) -
      STRATEGY_IST_OFFSET_MS,
  );
}

/** The IST calendar date (YYYY-MM-DD) of `now`. */
export function istDate(now: Date = new Date()): string {
  return ist(now).toISOString().slice(0, 10);
}

/** The IST hour (0–23) of `now`. */
export function istHour(now: Date = new Date()): number {
  return ist(now).getUTCHours();
}

/** The IST weekday (0 = Sunday … 6 = Saturday) of `now`. */
export function istWeekday(now: Date = new Date()): number {
  return ist(now).getUTCDay();
}
