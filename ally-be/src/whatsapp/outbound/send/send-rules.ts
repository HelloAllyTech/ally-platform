/**
 * WA-B §3: the send engine's rules that need no database. Pure, so each is tested on its own.
 */
import { addDays, atLocal, dayIn, minutesIn, parseHhmm } from '../zone-time';

/** Quiet hours when the owner hasn't set them: 9 pm to 8 am where the assistant is. */
export const DEFAULT_QUIET_HOURS = { start: '21:00', end: '08:00' } as const;

/** A confirmation to someone who wrote this recently isn't held for quiet hours: they're chatting. */
export const CHATTING_NOW_MS = 30 * 60 * 1000;

/** Meta's daily limit for a new number (business-initiated conversations in 24 hours). */
export const DEFAULT_DAILY_LIMIT = 250;

/** At most this many sends per number per one-minute tick, so a batch goes out over minutes. */
export const SENDS_PER_TICK_PER_NUMBER = 60;

/** How long a claimed send may take before it's treated as uncertain. */
export const SEND_LEASE_MS = 2 * 60 * 1000;

/** Retries of a transient failure, and the wait before each. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 120 * 60_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

/**
 * Meta's codes that clear by themselves: throughput (130429), an unknown or temporary error
 * (131000, 1, 2), service unavailable (131016), too many to one person (131056).
 */
const TRANSIENT_CODES = new Set([1, 2, 130429, 131000, 131016, 131056]);

/**
 * What a failed send means:
 * - `retry`: Meta answered with a code that clears by itself, or HTTP 5xx or 429. It wasn't sent.
 * - `uncertain`: no answer at all (a timeout, a dropped connection, an accepted send with no id).
 *   Meta may have delivered it, and it takes no idempotency key, so it is never sent again.
 * - `failed`: Meta refused it for good (its code says why).
 */
export function classifyFailure(
  error: unknown,
): 'retry' | 'uncertain' | 'failed' {
  const e = error as { code?: unknown; response?: { status?: number } };
  if (typeof e?.code === 'number')
    return TRANSIENT_CODES.has(e.code) ? 'retry' : 'failed';
  const status = e?.response?.status;
  if (typeof status === 'number')
    return status >= 500 || status === 429 ? 'retry' : 'failed';
  return 'uncertain';
}

/** When to try again after `attempts` attempts, or null when it's time to give up. */
export function retryAt(attempts: number, now: Date): Date | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  const delay =
    RETRY_DELAYS_MS[Math.max(0, attempts - 1)] ??
    RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
  return new Date(now.getTime() + delay);
}

export interface QuietHours {
  start?: string;
  end?: string;
}

/**
 * If `now` is inside quiet hours in `zone`, the instant they end; null when it isn't. Hours may
 * cross midnight (21:00 to 08:00) or not (13:00 to 14:00). Equal start and end means none.
 */
export function quietUntil(
  now: Date,
  zone: string,
  hours: QuietHours | undefined,
): Date | null {
  const start =
    parseHhmm(hours?.start) ?? parseHhmm(DEFAULT_QUIET_HOURS.start)!;
  const end = parseHhmm(hours?.end) ?? parseHhmm(DEFAULT_QUIET_HOURS.end)!;
  if (start === end) return null;
  const minute = minutesIn(zone, now);
  const today = dayIn(zone, now);
  if (start < end) {
    return minute >= start && minute < end ? atLocal(zone, today, end) : null;
  }
  // Crosses midnight: late evening ends tomorrow morning; early morning ends today.
  if (minute >= start) return atLocal(zone, addDays(today, 1), end);
  if (minute < end) return atLocal(zone, today, end);
  return null;
}
