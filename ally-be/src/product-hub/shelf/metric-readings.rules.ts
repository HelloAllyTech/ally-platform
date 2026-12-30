import {
  addDays,
  startOfUtcWeekMonday,
} from 'src/analytics/util/analytics-window.util';

/** 12-30: the numbers Ally can read by itself, each always worked out the same way. */
export const READING_KEYS = [
  'active_orgs',
  'learners_improving',
  'practice_rating',
  'practice_cost',
  'bot_chat_cost',
] as const;
export type ReadingKey = (typeof READING_KEYS)[number];

export interface MetricReading {
  key: ReadingKey;
  /**
   * `active_orgs` only: an organisation counts when at least `people` of its learners, and at least
   * `share` percent of them, practised in at least `weeks` of the last `of` full weeks.
   */
  share?: number;
  people?: number;
  weeks?: number;
  of?: number;
}

/** Why the last try gave no value: too few people or uses to say, or it broke (tried next day). */
export type ReadProblem = 'too_few' | 'failed';

export const READ = {
  EVERY_DAYS: 7,
  RETRY_DAYS: 1,
  PER_TICK: 2,
  /** Longer than any read: another server leaves a claimed metric alone this long. */
  CLAIM_HOURS: 1,
  WINDOW_DAYS: 30,
  RATING_DAYS: 90,
  /** An organisation's average counts with this many ratings. */
  RATINGS_MIN: 10,
  /** Below this many uses, a cost per use says nothing. */
  USES_MIN: 20,
} as const;

const BOUNDS = {
  share: [0, 100],
  people: [1, 1000],
  weeks: [1, 12],
  of: [1, 12],
} as const;

/** What was sent, checked; words the person can act on when it can't be used. */
export function cleanReading(
  raw: unknown,
): MetricReading | { problem: string } {
  const r = (raw ?? {}) as Partial<Record<string, unknown>>;
  const key = r.key as ReadingKey;
  if (!READING_KEYS.includes(key))
    return { problem: 'Pick one of the numbers Ally can read.' };
  if (key !== 'active_orgs') return { key };
  const out: MetricReading = { key };
  for (const [name, [min, max]] of Object.entries(BOUNDS)) {
    const v = r[name];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
      return {
        problem: 'Fill in when an organisation counts, in whole numbers.',
      };
    out[name as keyof typeof BOUNDS] = v;
  }
  if (out.weeks! > out.of!)
    return { problem: `There are only ${out.of} weeks to count.` };
  return out;
}

/** The last `of` full weeks, Monday to Sunday (UTC, as the charts count them). */
export function weeksBefore(now: Date, of: number) {
  const end = startOfUtcWeekMonday(now);
  return { start: addDays(end, -7 * of), end };
}

/** Enough digits to see a move: $0.0142, but 10.7 and 86. */
export function tidy(value: number): number {
  const digits = Math.abs(value) >= 1 || value === 0 ? 1 : 4;
  return Number(value.toFixed(digits));
}
