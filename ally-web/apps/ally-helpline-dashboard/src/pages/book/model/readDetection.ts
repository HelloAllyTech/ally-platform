/**
 * When does a chapter count as read? (PLAN §9.10, decision 6)
 *
 * Reached the end AND stayed long enough to have read some of it. The dwell is
 * the shorter of 20 seconds and 60% of the estimated reading time — so a
 * two-minute chapter needs ~20 s, not 72 s, and a 30-second skim of a long
 * chapter that jumps to the bottom doesn't count. Only time the page is visible
 * counts. The reader can always mark read/unread by hand.
 */
export const DEFAULT_MIN_DWELL_MS = 20_000;
export const DWELL_FRACTION = 0.6;

export const minDwellMs = (readingMinutes: number, cap: number = DEFAULT_MIN_DWELL_MS): number =>
  Math.min(cap, Math.max(0, readingMinutes) * 60_000 * DWELL_FRACTION);

export const shouldMarkRead = (p: {
  reachedEnd: boolean;
  dwellMs: number;
  readingMinutes: number;
  alreadyRead: boolean;
}): boolean => !p.alreadyRead && p.reachedEnd && p.dwellMs >= minDwellMs(p.readingMinutes);
