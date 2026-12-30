/**
 * 12-29 (owner): the whole system puts at most ten questions a day in front of a person who
 * decides, the best first. Pure rules, no I/O.
 *
 * A question is anything the Hub, the PM Agent, the Strategy Agent or another agent needs an
 * answer to, or a colleague passed on. PRDs waiting on the shelf, picking who leads one, and
 * the person's own work (edits to review, replies, an idea ready to go) are not questions.
 */
export const QUESTION_KINDS = [
  /** An agent's card in Decisions (Strategy, PM Agent, a bug, an outcome…). */
  'card',
  /** A question of someone's idea, passed to them. */
  'passed',
  /** "Outside the strategy bets", raised by someone's idea. */
  'bet',
  /** A question on a draft the Hub agent wrote. */
  'draft',
  /** What the Hub agent learned, to confirm. */
  'proposal',
] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** Lower is asked first. */
export const QUESTION_RANK = {
  /** An agent is stopped until it is answered. */
  blocking: 0,
  /** A colleague waits on it. */
  person: 1,
  /** It decides what a PRD says, or what the strategy is. */
  normal: 2,
  /** Tuning: nothing waits on it. */
  low: 3,
} as const;

export interface OpenQuestion {
  kind: QuestionKind;
  id: string;
  rank: number;
  since: Date | string | null;
}

export const questionKey = (q: { kind: QuestionKind; id: string }): string =>
  `${q.kind}:${q.id}`;

const time = (at: Date | string | null): number => {
  const t = at === null ? NaN : new Date(at).getTime();
  // An unknown date is not a reason to wait longer.
  return Number.isNaN(t) ? 0 : t;
};

/** Best first: how much waits on it, then the oldest, so nothing is passed over for ever. */
export const bestFirst = (open: readonly OpenQuestion[]): OpenQuestion[] =>
  [...open].sort(
    (a, b) =>
      a.rank - b.rank ||
      time(a.since) - time(b.since) ||
      questionKey(a).localeCompare(questionKey(b)),
  );

/** What one day looks like to a person, given what was put in front of them so far. */
export interface QuestionDay {
  limit: number;
  /** Put in front of them today, answered or not. */
  asked: number;
  /** Open, and waiting for another day. */
  waiting: number;
  /** The open ones they see now (`questionKey`). */
  shown: ReadonlySet<string>;
}

export function questionDay(
  open: readonly OpenQuestion[],
  asked: ReadonlySet<string>,
  limit: number,
): QuestionDay {
  const shown = new Set(open.map(questionKey).filter((k) => asked.has(k)));
  return {
    limit,
    asked: asked.size,
    waiting: new Set(open.map(questionKey)).size - shown.size,
    shown,
  };
}
