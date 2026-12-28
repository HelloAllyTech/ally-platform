import {
  type DecisionCheck,
  type DecisionRules,
  HUB_WORDS,
  type HubDefinitions,
} from "@api/productHubDecisionRules";

import { decisionRulesCopy as c, settingsBarCopy as bar } from "../copy";

/**
 * Settings › Opportunities' working copy, and what saving it would change (12-25). ally-be keeps
 * two lists, the manual opportunities' checks and the agent's; the page shows one, with a tick for
 * each, and splits it again on save. Pure, so it is tested alone.
 */

/** Who answers a check: the agent works it out, the idea's owner, or a named role or person. */
export type Who = "agent" | "owner" | "someone";

export interface CheckRow {
  /** Page-only: never sent. */
  id: string;
  label: string;
  check: string;
  required: boolean;
  /** Applies to opportunities someone writes. */
  manual: boolean;
  /** Applies to the agent's own opportunities. */
  agent: boolean;
  who: Who;
  /** With `someone`: exactly one of the two. */
  askRoleId: string | null;
  askUserId: number | null;
  /** The topic whose answerers the agent falls back on. */
  topic: string | null;
  /** Its key in each saved list; absent until saved there. */
  manualKey?: string;
  agentKey?: string;
}

export interface Questions {
  min: number;
  max: number;
}

export interface Draft {
  rows: CheckRow[];
  questions: Questions | null;
  definitions: HubDefinitions | null;
}

/** ally-be `DEFINITION_LIMITS`. */
export const DEFINITION_LIMITS = { text: 1000, points: 15, examples: 12 };
/** ally-be `HUB_AGENT_BOUNDS`. */
export const QUESTION_BOUNDS = { min: [0, 5], max: [1, 20] } as const;

/** The points as saved: a blank line isn't one. */
export const pointsOf = (good: string[]): string[] => good.map(x => x.trim()).filter(Boolean);

const askOf = (x: DecisionCheck) => ({
  askRoleId: x.askRoleId ?? null,
  askUserId: x.askUserId ?? null,
});
const named = (x: DecisionCheck) => !!x.askRoleId || x.askUserId != null;

/** The same check in both lists: said the same way, needed the same, and asked of the same person. */
const sameCheck = (m: DecisionCheck, a: DecisionCheck): boolean =>
  m.key === a.key &&
  m.label === a.label &&
  m.check === a.check &&
  m.required === a.required &&
  (m.askRoleId ?? null) === (a.askRoleId ?? null) &&
  (m.askUserId ?? null) === (a.askUserId ?? null);

export const draftOf = (
  r: Pick<DecisionRules, "manual" | "notes" | "questions" | "definitions">,
): Draft => {
  const taken = new Set<DecisionCheck>();
  const base = (x: DecisionCheck) => ({
    label: x.label,
    check: x.check,
    required: x.required,
    ...askOf(x),
    topic: x.topic ?? null,
  });
  const manual = r.manual.map((m): CheckRow => {
    const twin = r.notes.find(a => !taken.has(a) && sameCheck(m, a));
    if (twin) taken.add(twin);
    return {
      ...base(m),
      id: `m:${m.key ?? m.label}`,
      manual: true,
      agent: !!twin,
      who: named(m) ? "someone" : m.who === "person" ? "owner" : "agent",
      manualKey: m.key,
      ...(twin ? { agentKey: twin.key } : {}),
    };
  });
  const agent = r.notes
    .filter(a => !taken.has(a))
    .map(
      (a): CheckRow => ({
        ...base(a),
        id: `a:${a.key ?? a.label}`,
        manual: false,
        agent: true,
        who: named(a) ? "someone" : "agent",
        agentKey: a.key,
      }),
    );
  return {
    rows: [...manual, ...agent],
    questions: r.questions ? { ...r.questions } : null,
    definitions: r.definitions ?? null,
  };
};

/**
 * One row changed, added or put back. An agent opportunity has no idea owner to ask; and a check
 * ticked into a list that already holds it under the same key takes that one's place.
 */
export const withRow = (rows: CheckRow[], next: CheckRow): CheckRow[] => {
  const row: CheckRow = {
    ...next,
    who: next.who === "owner" && !next.manual ? "agent" : next.who,
    ...(next.who === "someone" ? {} : { askRoleId: null, askUserId: null }),
  };
  if (row.manual) row.manualKey ??= row.agentKey;
  if (row.agent) row.agentKey ??= row.manualKey;
  const replaced = (x: CheckRow) =>
    x.id !== row.id &&
    ((row.manual && x.manual && !!x.manualKey && x.manualKey === row.manualKey) ||
      (row.agent && x.agent && !!x.agentKey && x.agentKey === row.agentKey));
  const kept = rows.filter(x => !replaced(x));
  return kept.some(x => x.id === row.id)
    ? kept.map(x => (x.id === row.id ? row : x))
    : [...kept, row];
};

export const countIn = (rows: CheckRow[]) => ({
  manual: rows.filter(x => x.manual).length,
  agent: rows.filter(x => x.agent).length,
});

const whereOf = (x: CheckRow): string =>
  x.manual && x.agent
    ? c.checks.both
    : x.manual
      ? c.checks.manual
      : x.agent
        ? c.checks.agent
        : c.checks.nowhere;
export { whereOf };

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const definitionChanges = (
  a: HubDefinitions,
  b: HubDefinitions,
): { changes: string[]; problems: string[] } => {
  const changes: string[] = [];
  const problems: string[] = [];
  HUB_WORDS.forEach(w => {
    const word = c.definitions.words[w];
    if (!b.words[w].is.trim() || !b.words[w].isNot.trim())
      problems.push(c.warnings.wordMissing(word));
    else if (!same(a.words[w], b.words[w])) changes.push(c.changes.word(word));
  });
  const points = pointsOf(b.good);
  if (!points.length) problems.push(c.warnings.noPoints);
  else if (points.length > DEFINITION_LIMITS.points)
    problems.push(c.warnings.tooManyPoints(DEFINITION_LIMITS.points));
  else if (points.some(x => x.length > DEFINITION_LIMITS.text))
    problems.push(c.warnings.longPoint(DEFINITION_LIMITS.text));
  else if (!same(pointsOf(a.good), points)) changes.push(c.changes.good);
  if (!b.tooBig.trim() || !b.tooSmall.trim()) problems.push(c.warnings.noSize);
  else if (a.tooBig !== b.tooBig || a.tooSmall !== b.tooSmall) changes.push(c.changes.size);
  if (a.examples.length !== b.examples.length)
    changes.push(
      bar.change(c.changes.examplesName, String(a.examples.length), String(b.examples.length)),
    );
  else if (!same(a.examples, b.examples)) changes.push(c.changes.examplesEdited);
  return { changes, problems };
};

/** What saving would change, in plain lines; what stops it; and what needs a second look. */
export const reviewDraft = (
  was: Draft,
  now: Draft,
  /** Who answers a check, as its row says it. */
  whoName: (row: CheckRow) => string,
): { changes: string[]; problems: string[]; warnings: string[] } => {
  const changes: string[] = [];
  const problems: string[] = [];
  const warnings: string[] = [];
  if (was.definitions && now.definitions) {
    const d = definitionChanges(was.definitions, now.definitions);
    changes.push(...d.changes);
    problems.push(...d.problems);
  }
  const old = new Map(was.rows.map(x => [x.id, x]));
  now.rows.forEach(x => {
    const o = old.get(x.id);
    if (!x.manual && !x.agent) problems.push(c.warnings.nowhere(x.label));
    if (!o) {
      changes.push(c.changes.added(x.label));
      return;
    }
    if (o.label !== x.label || o.check !== x.check) changes.push(c.changes.reworded(x.label));
    if (whereOf(o) !== whereOf(x))
      changes.push(bar.change(c.changes.applies(x.label), low(whereOf(o)), low(whereOf(x))));
    if (whoName(o) !== whoName(x) || o.askRoleId !== x.askRoleId || o.askUserId !== x.askUserId)
      changes.push(bar.change(c.changes.who(x.label), whoName(o), whoName(x)));
    if (o.required !== x.required) {
      const word = (on: boolean) => low(on ? c.checks.required : c.checks.optional);
      changes.push(bar.change(c.changes.needed(x.label), word(o.required), word(x.required)));
    }
  });
  was.rows
    // Ticked into another row's list, it is that row now, not a removed check.
    .filter(
      o =>
        !now.rows.some(
          x =>
            x.id === o.id ||
            (o.manual && x.manual && x.manualKey === o.manualKey) ||
            (o.agent && x.agent && x.agentKey === o.agentKey),
        ),
    )
    .forEach(o => changes.push(c.changes.removed(o.label)));
  const kept = now.rows.filter(x => old.has(x.id)).map(x => x.id);
  const order = was.rows.filter(x => kept.includes(x.id)).map(x => x.id);
  if (order.join() !== kept.join()) changes.push(c.changes.order);

  if (!now.rows.some(x => x.manual && x.required))
    problems.push(c.warnings.noneRequired(c.checks.manual));
  if (!now.rows.some(x => x.agent && x.required))
    problems.push(c.warnings.noneRequired(c.checks.agent));
  if (!now.rows.some(x => x.manual && x.required && x.who !== "agent"))
    warnings.push(c.warnings.nobodyAsked);

  if (was.questions && now.questions) {
    const q = now.questions;
    (["min", "max"] as const).forEach(k => {
      const name = k === "min" ? c.questions.leastName : c.questions.mostName;
      const [lo, hi] = QUESTION_BOUNDS[k];
      if (!Number.isInteger(q[k]) || q[k] < lo || q[k] > hi)
        problems.push(c.warnings.range(name, lo, hi));
      else if (q[k] !== was.questions![k])
        changes.push(bar.change(name, String(was.questions![k]), String(q[k])));
    });
    if (q.min > q.max) problems.push(bar.leastOverMost(c.changes.questions));
  }
  return { changes, problems, warnings };
};

/** The body a save sends: one list for each kind of opportunity, the agent's in its saved order. */
export const bodyOf = (now: Draft, saved: Pick<DecisionRules, "version" | "notes">) => {
  const one = (x: CheckRow, key: string | undefined): DecisionCheck => ({
    ...(key ? { key } : {}),
    label: x.label,
    check: x.check,
    required: x.required,
    askRoleId: x.who === "someone" ? x.askRoleId : null,
    askUserId: x.who === "someone" ? x.askUserId : null,
  });
  const place = (x: CheckRow) => {
    const i = saved.notes.findIndex(a => !!a.key && a.key === x.agentKey);
    return i < 0 ? saved.notes.length : i;
  };
  return {
    baseVersion: saved.version,
    manual: now.rows
      .filter(x => x.manual)
      .map(x => ({
        ...one(x, x.manualKey),
        who: x.who === "agent" ? ("agent" as const) : ("person" as const),
      })),
    notes: now.rows
      .filter(x => x.agent)
      .sort((a, b) => place(a) - place(b))
      .map(x => one(x, x.agentKey)),
    ...(now.questions ? { questions: now.questions } : {}),
    ...(now.definitions
      ? { definitions: { ...now.definitions, good: pointsOf(now.definitions.good) } }
      : {}),
  };
};
