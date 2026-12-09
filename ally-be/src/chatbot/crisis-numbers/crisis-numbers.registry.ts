/**
 * OX1 §6: the helpline numbers Ally itself puts in crisis replies, each with its source and the
 * date someone at Ally last checked it. Metadata only: the crisis replies keep their own fixed
 * text (`INDIA_CRISIS_LINES` in `engine/blocked-notice.ts`), and a CI parity spec
 * (`test/crisis-numbers-parity.spec.ts`) fails when this list and those lines disagree.
 *
 * Numbers are never written from a model's memory. To record a re-check, change `lastChecked`
 * in a reviewed PR.
 */
export interface CrisisNumberEntry {
  /** What people call it. */
  name: string;
  number: string;
  /** Who publishes the number. */
  source: string;
  sourceUrl: string;
  /** ISO date (YYYY-MM-DD) someone at Ally last checked the number against its source. */
  lastChecked: string;
  /** Where Ally's crisis replies give it. */
  region: 'india';
}

/** After this many days, Ally admins see "Check again". The number keeps working. */
export const CHECK_AGAIN_DAYS = 90;

export const CRISIS_NUMBERS: readonly CrisisNumberEntry[] = [
  {
    name: 'Emergency (ERSS)',
    number: '112',
    source: 'Emergency Response Support System, Ministry of Home Affairs',
    sourceUrl: 'https://112.gov.in',
    lastChecked: '2026-12-09',
    region: 'india',
  },
  {
    name: 'Tele-MANAS',
    number: '14416',
    source: 'Tele-MANAS, Ministry of Health and Family Welfare',
    sourceUrl: 'https://telemanas.mohfw.gov.in',
    lastChecked: '2026-12-09',
    region: 'india',
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since a YYYY-MM-DD date (0 on the day itself). */
export function daysSince(date: string, now = new Date()): number {
  const at = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(at)) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((now.getTime() - at) / DAY_MS));
}

/** The registry numbers due a re-check. */
export const dueForCheck = (
  now = new Date(),
  numbers: readonly CrisisNumberEntry[] = CRISIS_NUMBERS,
): CrisisNumberEntry[] =>
  numbers.filter(
    (entry) => daysSince(entry.lastChecked, now) >= CHECK_AGAIN_DAYS,
  );
