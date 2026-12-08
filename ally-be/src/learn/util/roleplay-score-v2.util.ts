import { BehaviorInstructionCategory } from '../enum/behavior-instruction.enum';

/**
 * Roleplay Pilot phase 4, scoring v2 — the pure half (no database, no model).
 *
 * Today's score (v1) is a running total in ally-ai-learn: every counselor message is checked
 * alone against each behaviour, and a hit adds the behaviour's points every time. So the score
 * mostly counts turns, and poor practice that is an omission ("does not ask about harm") can
 * never be seen in one message. v2 reads the whole ended conversation once and decides each
 * behaviour once: a SHOULD_DO shown earns its points once, a SHOULD_NOT_DO done (or a needed
 * step never taken) costs its points once. Events keep the points v1 gave them.
 */

/** One rubric row of the roleplay, as the judge sees it. */
export interface ScoringBehaviour {
  /** scenario_behavior_instructions.id */
  id: string;
  category: BehaviorInstructionCategory;
  /** Resolved points (category default applied): positive for SHOULD_DO, usually negative otherwise. */
  points: number;
  /** The behaviour names grouped in this row. */
  names: string[];
}

export interface TranscriptMessage {
  role: 'helper' | 'client';
  content: string;
}

export type BehaviourVerdictValue = 'yes' | 'no' | 'unclear';

/** The judge's verdict on one named behaviour. */
export interface BehaviourItemVerdict {
  name: string;
  verdict: BehaviourVerdictValue;
  /** With several judge runs: how each run answered (absent for a single run). */
  votes?: { yes: number; no: number; unclear: number };
  /** Transcript line numbers the judge cited. */
  lines: number[];
  reason: string;
}

/**
 * One rubric row, decided from its behaviours' verdicts. A SHOULD_DO row earns its points in
 * proportion to the behaviours shown (a row of six skills is not earned by one of them); a
 * SHOULD_NOT_DO row costs its full points when any of its poor practices happened.
 */
export interface BehaviourVerdict {
  id: string;
  category: BehaviorInstructionCategory;
  names: string[];
  /** 'yes' when any behaviour was shown (SHOULD_DO) or done (SHOULD_NOT_DO). */
  verdict: BehaviourVerdictValue;
  /** Every line cited for the row's 'yes' behaviours. */
  lines: number[];
  /** The reasons of the row's 'yes' behaviours (or the first reason when none). */
  reason: string;
  items: BehaviourItemVerdict[];
  /** What this row adds to the v2 score. */
  points: number;
}

export interface ScoreV2 {
  /** Events' points (as v1 gave them) plus each behaviour decided once. Same units as v1. */
  score: number;
  /**
   * Behaviour points earned (good shown minus poor done) over the SHOULD_DO points available,
   * 0–100. Null when the rubric has no SHOULD_DO points. Events are left out: their maximum is
   * not known.
   */
  percent: number | null;
  behaviourPoints: number;
  eventsScore: number;
  shouldDoAvailable: number;
}

/** Longest transcript sent to the judge; a longer one keeps its start and end. */
export const MAX_TRANSCRIPT_CHARS = 60_000;
const MAX_MESSAGE_CHARS = 2_000;
const MAX_REASON_CHARS = 240;

/**
 * Numbered lines, one per message: `[3] Helper: ...`. Empty messages are dropped. When the
 * whole is too long the middle goes (the opening and the end are where the judge needs to look
 * for steps left undone), marked so the judge knows lines are missing.
 */
export function formatTranscript(
  messages: TranscriptMessage[],
  maxChars = MAX_TRANSCRIPT_CHARS,
): { text: string; lines: number; helperLines: number } {
  const lines = messages
    .map((m) => ({
      ...m,
      content: (m.content ?? '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((m) => m.content)
    .map(
      (m, i) =>
        `[${i + 1}] ${m.role === 'helper' ? 'Helper' : 'Client'}: ${m.content.slice(0, MAX_MESSAGE_CHARS)}`,
    );
  const helperLines = messages.filter(
    (m) => m.role === 'helper' && (m.content ?? '').trim(),
  ).length;
  let text = lines.join('\n');
  if (text.length > maxChars) {
    const head: string[] = [];
    const tail: string[] = [];
    let used = 0;
    let i = 0;
    let j = lines.length - 1;
    // Alternate from both ends until the budget is spent.
    while (i <= j) {
      const next = head.length <= tail.length ? lines[i] : lines[j];
      if (used + next.length + 1 > maxChars - 80) break;
      used += next.length + 1;
      if (head.length <= tail.length) head.push(lines[i++]);
      else tail.unshift(lines[j--]);
    }
    text = [
      ...head,
      `[… lines ${i + 1}–${j + 1} left out for length …]`,
      ...tail,
    ].join('\n');
  }
  return { text, lines: lines.length, helperLines };
}

/** The id the judge answers for one behaviour of a row: `<row id>#<n>`, n from 1. */
const itemId = (rowId: string, index: number) => `${rowId}#${index + 1}`;

/** The rubric as the judge reads it: one entry per named behaviour, never the points. */
export function rubricForJudge(behaviours: ScoringBehaviour[]): string {
  return JSON.stringify(
    behaviours.flatMap((b) =>
      b.names.map((name, i) => ({
        id: itemId(b.id, i),
        category: b.category,
        behaviour: name,
      })),
    ),
    null,
    2,
  );
}

const asObject = (raw: unknown): Record<string, any> => {
  if (raw && typeof raw === 'object') return raw as Record<string, any>;
  if (typeof raw !== 'string') return {};
  const text = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '');
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/**
 * The judge's answer against the rubric. A behaviour the judge left out, or answered with
 * something other than yes/no/unclear, is "unclear": it neither earns nor costs, so a sloppy
 * answer can never move points it did not decide. Ids the rubric does not hold are ignored.
 */
export function parseJudgeAnswer(
  raw: unknown,
  behaviours: ScoringBehaviour[],
  lineCount: number,
): { verdicts: BehaviourVerdict[]; answered: number; asked: number } {
  const answer = asObject(raw);
  const list: unknown[] = Array.isArray(answer.behaviours)
    ? answer.behaviours
    : Array.isArray(answer.behaviors)
      ? answer.behaviors
      : [];
  const byId = new Map<string, Record<string, any>>();
  for (const item of list) {
    const entry = asObject(item);
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (id && !byId.has(id)) byId.set(id, entry);
  }
  let answered = 0;
  let asked = 0;
  const verdicts = behaviours.map((b): BehaviourVerdict => {
    const items = b.names.map((name, i): BehaviourItemVerdict => {
      asked += 1;
      const entry = byId.get(itemId(b.id, i));
      const value =
        typeof entry?.verdict === 'string'
          ? entry.verdict.trim().toLowerCase()
          : '';
      if (value === 'yes' || value === 'no' || value === 'unclear') {
        answered += 1;
      }
      const verdict: BehaviourVerdictValue =
        value === 'yes' || value === 'no' ? value : 'unclear';
      const lines = (Array.isArray(entry?.lines) ? entry!.lines : [])
        .map((n: unknown) => Number(n))
        .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= lineCount);
      return {
        name,
        verdict,
        lines: [...new Set<number>(lines)].sort((x, y) => x - y),
        reason:
          typeof entry?.reason === 'string'
            ? entry.reason.trim().slice(0, MAX_REASON_CHARS)
            : '',
      };
    });
    return rowFromItems(b, items);
  });
  return { verdicts, answered, asked };
}

/** A rubric row decided from its behaviours' verdicts (shared by one run and the vote). */
function rowFromItems(
  b: ScoringBehaviour,
  items: BehaviourItemVerdict[],
): BehaviourVerdict {
  const yes = items.filter((it) => it.verdict === 'yes');
  const decided = items.filter((it) => it.verdict !== 'unclear');
  const points =
    b.category === BehaviorInstructionCategory.SHOULD_DO
      ? Math.round((b.points * yes.length) / Math.max(1, items.length))
      : yes.length
        ? b.points
        : 0;
  return {
    id: b.id,
    category: b.category,
    names: b.names,
    verdict: yes.length ? 'yes' : decided.length ? 'no' : 'unclear',
    lines: [...new Set(yes.flatMap((it) => it.lines))].sort((x, y) => x - y),
    reason: (yes.length ? yes : items)
      .map((it) => it.reason)
      .filter(Boolean)
      .slice(0, 3)
      .join(' '),
    items,
    points,
  };
}

/**
 * Several judge runs on the same conversation, combined per behaviour by majority: one run's
 * flip on a heavy row moved a score by a third, and a vote is what keeps a learner's score from
 * depending on which run they got. A tie (or a majority of "unclear") is "unclear", which moves
 * no points. Lines and reason come from the runs on the winning side.
 */
export function combineRuns(
  behaviours: ScoringBehaviour[],
  runs: BehaviourVerdict[][],
): BehaviourVerdict[] {
  if (runs.length === 1) return runs[0];
  return behaviours.map((b) => {
    const items = b.names.map((name, i): BehaviourItemVerdict => {
      const answers = runs
        .map((run) => run.find((r) => r.id === b.id)?.items[i])
        .filter((it): it is BehaviourItemVerdict => Boolean(it));
      const votes = { yes: 0, no: 0, unclear: 0 };
      for (const it of answers) votes[it.verdict] += 1;
      const verdict: BehaviourVerdictValue =
        votes.yes > votes.no && votes.yes > votes.unclear
          ? 'yes'
          : votes.no > votes.yes && votes.no > votes.unclear
            ? 'no'
            : 'unclear';
      const winners = answers.filter((it) => it.verdict === verdict);
      return {
        name,
        verdict,
        votes,
        lines: [...new Set(winners.flatMap((it) => it.lines))].sort(
          (x, y) => x - y,
        ),
        reason: winners.find((it) => it.reason)?.reason ?? '',
      };
    });
    return rowFromItems(b, items);
  });
}

/** The v2 score from the verdicts: each behaviour once, plus events as v1 scored them. */
export function scoreFromVerdicts(
  behaviours: ScoringBehaviour[],
  verdicts: BehaviourVerdict[],
  eventsScore: number,
): ScoreV2 {
  const behaviourPoints = verdicts.reduce((sum, v) => sum + v.points, 0);
  const shouldDoAvailable = behaviours
    .filter(
      (b) =>
        b.category === BehaviorInstructionCategory.SHOULD_DO && b.points > 0,
    )
    .reduce((sum, b) => sum + b.points, 0);
  const percent =
    shouldDoAvailable > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((100 * behaviourPoints) / shouldDoAvailable),
          ),
        )
      : null;
  return {
    score: eventsScore + behaviourPoints,
    percent,
    behaviourPoints,
    eventsScore,
    shouldDoAvailable,
  };
}
