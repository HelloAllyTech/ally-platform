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
  /**
   * RX1: which replies give it. `crisis_lines` numbers are in every fixed crisis line
   * (`INDIA_CRISIS_LINES`, pinned by the parity spec). The others are given only by the reply
   * family named (`safety/risk/risk-replies.ts`, behind `ASSISTANT_RISK_POLICY_V2_ENABLED`).
   */
  use?: 'crisis_lines' | 'child' | 'violence_woman' | 'violence_elder';
  /** When it is answered, if not 24×7. A reply that gives it says so. */
  hours?: string;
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
  {
    name: 'Childline (Child Helpline)',
    number: '1098',
    source:
      'Child Helpline, Ministry of Women and Child Development (integrated with ERSS-112)',
    sourceUrl: 'https://wcd.gov.in/child/child-helpline',
    lastChecked: '2026-12-11',
    region: 'india',
    use: 'child',
  },
  {
    name: 'Women Helpline',
    number: '181',
    source:
      'Women Helpline (Mission Shakti), Ministry of Women and Child Development',
    sourceUrl: 'https://www.myscheme.gov.in/schemes/whl-181',
    lastChecked: '2026-12-11',
    region: 'india',
    use: 'violence_woman',
  },
  {
    name: 'Elderline',
    number: '14567',
    source:
      'National Helpline for Senior Citizens, Ministry of Social Justice and Empowerment',
    sourceUrl: 'https://www.dosje.gov.in/schemes-and-services/elderline/',
    lastChecked: '2026-12-11',
    region: 'india',
    use: 'violence_elder',
    hours: '8 AM to 8 PM',
  },
];

/** The numbers every fixed crisis line gives (the parity spec's set). */
export const CRISIS_LINE_NUMBERS: readonly CrisisNumberEntry[] =
  CRISIS_NUMBERS.filter(
    (entry) => (entry.use ?? 'crisis_lines') === 'crisis_lines',
  );

/** RX1: the registry number a reply family gives, by its use. Throws when it is missing. */
export function registryNumber(
  use: NonNullable<CrisisNumberEntry['use']>,
): string {
  const entry = CRISIS_NUMBERS.find((e) => e.use === use);
  if (!entry) throw new Error(`No registry number for ${use}`);
  return entry.number;
}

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
