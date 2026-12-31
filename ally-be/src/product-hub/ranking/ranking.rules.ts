/**
 * 12-28 (owner): the strongest proposal is decided first. Four things make it strong: who and
 * what stands behind it, the strategy it serves, how much it would change, and what the product
 * owners accepted and turned down before, with their reasons. A decision model answers the last
 * three (ally-ai `ranking.py`); code weighs them here. The order is all it moves: nothing is
 * hidden, dropped or left to run out for being weak.
 */
export const RANK_WEIGHTS = {
  evidence: 25,
  fit: 25,
  impact: 30,
  /** What past decisions say, once there are many of them. */
  ownerMax: 40,
  /** With this many decisions it counts half of `ownerMax`. */
  ownerHalfAt: 5,
} as const;

/** Changed when the weights or the questions change, so everything waiting is judged again. */
export const RANK_VERSION = 1;

export const RANK_LIMITS = {
  /** Proposals judged in one request, and past decisions read (newest first). */
  BATCH: 60,
  DECISIONS: 20,
  READ: 200,
  WORDS: 160,
  /** Decisions made in quick succession are learned from together. */
  SOON_MS: 15_000,
} as const;

/** What a proposal's place was worked out from, as stored. */
export interface Rank {
  score: number;
  /** Which decisions, strategy and weights it was judged by. */
  basis: string;
  people: number;
  sources: number;
  lane: string | null;
  like: { title: string; accepted: boolean } | null;
}

export interface Judged {
  fit: number;
  impact: number;
  /** Null when nothing has been decided yet. */
  owner: number | null;
}

const unit = (n: number) => Math.min(1, Math.max(0, Number(n) || 0));

/** One person is a fair start and each more adds less; other sources count half as much. */
export const evidenceOf = (people: number, sources: number): number =>
  1 - 0.6 ** (Math.max(0, people) + Math.min(4, Math.max(0, sources)) / 2);

export function rankScore(
  j: Judged,
  people: number,
  sources: number,
  decisions: number,
): number {
  const w = RANK_WEIGHTS;
  const owner =
    j.owner === null || decisions <= 0
      ? 0
      : (w.ownerMax * decisions) / (decisions + w.ownerHalfAt);
  const sum =
    w.evidence * evidenceOf(people, sources) +
    w.fit * unit(j.fit) +
    w.impact * unit(j.impact) +
    owner * unit(j.owner ?? 0);
  const total = w.evidence + w.fit + w.impact + owner;
  return Math.round((1000 * sum) / total) / 10;
}

/** What Decisions sorts by. */
export interface Placed {
  rank: Pick<Rank, 'score'> | null;
  notNowAt: Date | string | null;
  /** The newest note about the same thing that came after it was written up. */
  supportedAt: Date | string | null;
  submittedAt: Date | string;
}

/** What a proposal loses for each stronger one, or one that waits already, on the same goal. */
export const SAME_GOAL_COST = 10;

/**
 * Which to write next: the strongest, spread over the strategy. By strength alone one goal took every
 * place and the others none. `taken`: the goals of those that wait already.
 */
export function spread<T extends { score: number; lane: string | null }>(
  from: readonly T[],
  taken: readonly (string | null)[],
  limit: number,
): T[] {
  const on = new Map<string, number>();
  const add = (lane: string | null) =>
    on.set(lane ?? '', (on.get(lane ?? '') ?? 0) + 1);
  taken.forEach(add);
  const left = [...from];
  const out: T[] = [];
  while (left.length && out.length < limit) {
    const worth = (x: T) =>
      x.score - SAME_GOAL_COST * (on.get(x.lane ?? '') ?? 0);
    let best = 0;
    // The first of equals: they come strongest and newest first.
    left.forEach((x, i) => {
      if (worth(x) > worth(left[best])) best = i;
    });
    const [pick] = left.splice(best, 1);
    add(pick.lane);
    out.push(pick);
  }
  return out;
}

const at = (d: Date | string | null) => (d ? new Date(d).getTime() : 0);

/** Put off, and nothing new has come in since. */
export const putOff = (p: Placed): boolean =>
  !!p.notNowAt && at(p.supportedAt) <= at(p.notNowAt);

/** Strongest first; not judged yet after those; put off at the back, the longest wait first. */
export function byStrength(a: Placed, b: Placed): number {
  const off = Number(putOff(a)) - Number(putOff(b));
  if (off) return off;
  if (putOff(a)) return at(a.notNowAt) - at(b.notNowAt);
  return (
    (b.rank?.score ?? -1) - (a.rank?.score ?? -1) ||
    at(a.submittedAt) - at(b.submittedAt)
  );
}
