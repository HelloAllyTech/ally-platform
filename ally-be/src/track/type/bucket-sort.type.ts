/**
 * BUCKET_SORT ("Bucket sort") component types.
 *
 * The learner is handed a pile of items and a few labelled buckets and drops
 * each item into the bucket they think it belongs in. The moment they place
 * one, they are told whether it was right — and, if it wasn't, which bucket it
 * actually belongs in and why. The point is to surface a misconception while
 * it is still the learner's own guess, ideally *before* the course teaches
 * over it, which is why it is feedback-first and never gates anything.
 *
 * It is deliberately not a quiz question. A quiz submits every answer at once
 * with the key stripped, which is the opposite of what makes this useful. Here
 * the key stays on the server and is revealed one item at a time, as each is
 * placed (see `TrackBucketSortService`).
 *
 * What is recorded is the learner's FIRST placement of each item: that is the
 * guess that exposes the misconception. After feedback the item is settled in
 * its correct bucket, so a second look is never a copy of the answer.
 *
 * By default the component completes once every item has been placed,
 * whatever the score. OPP-0915: a trainer can set a pass mark — then a round
 * (one pass through every item) completes the item only if its first-try
 * score reaches the mark — and limit the rounds. A learner who uses every
 * round without passing gets a fresh set after a cooldown, the same rule as a
 * branching scenario, so nobody is locked out of a course for good.
 */
import { BRANCHING_ROUND_COOLDOWN_MS } from './branching.type';

export interface BucketSortBucket {
  id: string;
  /** The category name shown on the bucket, e.g. "Active listening". */
  label: string;
  /** Optional one-liner that says what belongs here. */
  description?: string;
}

export interface BucketSortItem {
  id: string;
  /** The thing to sort, e.g. "Repeating back what the client just said". */
  text: string;
  /** The bucket this item belongs in. Server-only until the item is placed. */
  bucketId: string;
  /**
   * Why it belongs there. Shown after the learner places the item, right or
   * wrong, so the teaching lands on the right answer as well as the wrong one.
   */
  explanation?: string;
}

export interface BucketSortSettings {
  /**
   * First-try percent (0-100) a round must reach to complete the item.
   * 0 or absent = no pass mark: any finished round completes it. Mirrored
   * into completionCriteria.passScore on save.
   */
  passScore?: number;
  /** Rounds allowed before the cooldown; null or absent = unlimited. */
  maxAttempts?: number | null;
}

export interface BucketSortContent {
  /** Optional framing shown above the buckets. Translatable. */
  intro?: string;
  buckets: BucketSortBucket[];
  items: BucketSortItem[];
  settings?: BucketSortSettings;
}

/** One finished round, kept so attempts can be counted. */
export interface BucketSortRun {
  /** First-try percent for the round. */
  score: number;
  /** ISO timestamp the round finished. */
  at: string;
}

/** The most rounds kept; only reachable with no attempt limit. */
export const BUCKET_SORT_MAX_STORED_RUNS = 50;

export interface BucketSortRoundState {
  /** Finished rounds that count against `maxAttempts`. */
  runs: BucketSortRun[];
  attemptsUsed: number;
  /** True while no rounds are left and the item is not completed. */
  exhausted: boolean;
  /** ISO timestamp a fresh set of rounds opens, only while exhausted. */
  nextRoundAt: string | null;
}

/**
 * The learner's attempt state, derived on read so nothing runs on a timer: a
 * set of rounds that used every attempt more than a cooldown ago reads as
 * empty, and the stored runs are replaced on the next write. A completed item
 * replays freely and is never exhausted.
 */
export function resolveBucketSortRound(
  storedRuns: BucketSortRun[] | undefined,
  maxAttempts: number | null | undefined,
  completed: boolean,
  now: Date,
): BucketSortRoundState {
  const runs = storedRuns ?? [];
  const limit = maxAttempts ?? null;
  if (completed || limit === null || runs.length < limit) {
    return {
      runs,
      attemptsUsed: runs.length,
      exhausted: false,
      nextRoundAt: null,
    };
  }
  const opensAt =
    new Date(runs[runs.length - 1].at).getTime() + BRANCHING_ROUND_COOLDOWN_MS;
  if (now.getTime() >= opensAt) {
    return { runs: [], attemptsUsed: 0, exhausted: false, nextRoundAt: null };
  }
  return {
    runs,
    attemptsUsed: runs.length,
    exhausted: true,
    nextRoundAt: new Date(opensAt).toISOString(),
  };
}

/** One placed item, as stored on the learner's progress row. */
export interface BucketSortAnswer {
  /** The bucket the learner chose on their first try. */
  bucketId: string;
  correct: boolean;
}
