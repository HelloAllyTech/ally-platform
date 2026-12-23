import {
  type DecisionCheck,
  type DecisionLimits,
  type DecisionRules,
  HUB_WORDS,
  type HubDefinitions,
} from "@api/productHubDecisionRules";

import { decisionRulesCopy as c } from "../copy";

/** The page's working copy, and what saving it would change (12-23). Pure, so it is tested alone. */
export type ListName = "manual" | "notes";
export const LISTS: ListName[] = ["manual", "notes"];

/** `id` is the check's key, or a page-only one for a check that isn't saved yet. */
export type DraftCheck = DecisionCheck & { id: string };

export interface Draft {
  manual: DraftCheck[];
  notes: DraftCheck[];
  limits: DecisionLimits;
  /** Null: ally-be doesn't have them yet, and the page leaves the section out. */
  definitions: HubDefinitions | null;
}

/** ally-be `DEFINITION_LIMITS`. */
export const DEFINITION_LIMITS = { text: 1000, points: 15, examples: 12 };

/** The points as saved: a blank line isn't one. */
export const pointsOf = (good: string[]): string[] => good.map(x => x.trim()).filter(Boolean);

export type LimitName = "evidenceMinSignals" | "evidenceMinPersonNotes" | "queueMax";
/** ally-be `HUB_AGENT_BOUNDS`. */
export const LIMIT_BOUNDS: Record<LimitName, readonly [number, number]> = {
  evidenceMinSignals: [2, 10],
  evidenceMinPersonNotes: [0, 5],
  queueMax: [1, 20],
};
export const LIMIT_NAMES = Object.keys(LIMIT_BOUNDS) as LimitName[];

export const draftOf = (
  r: Pick<DecisionRules, "manual" | "notes" | "limits" | "definitions">,
): Draft => ({
  manual: r.manual.map(x => ({ ...x, id: x.key ?? x.label })),
  notes: r.notes.map(x => ({ ...x, id: x.key ?? x.label })),
  limits: { ...r.limits },
  definitions: r.definitions ?? null,
});

export const requiredIn = (list: DraftCheck[]): number => list.filter(x => x.required).length;

/** What saving would change, in plain lines, and what stops it or needs a second look. */
export const reviewDraft = (
  was: Draft,
  now: Draft,
): { changes: string[]; warnings: string[]; blocked: boolean } => {
  const changes: string[] = [];
  const warnings: string[] = [];
  let blocked = false;
  const block = (text: string) => {
    blocked = true;
    warnings.push(text);
  };
  if (was.definitions && now.definitions) {
    const [a, b] = [was.definitions, now.definitions];
    const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
    HUB_WORDS.forEach(w => {
      const word = c.definitions.words[w];
      if (!b.words[w].is.trim() || !b.words[w].isNot.trim()) block(c.warnings.wordMissing(word));
      else if (!same(a.words[w], b.words[w])) changes.push(c.changes.word(word));
    });
    const points = pointsOf(b.good);
    if (!points.length) block(c.warnings.noPoints);
    else if (points.length > DEFINITION_LIMITS.points)
      block(c.warnings.tooManyPoints(DEFINITION_LIMITS.points));
    else if (points.some(x => x.length > DEFINITION_LIMITS.text))
      block(c.warnings.longPoint(DEFINITION_LIMITS.text));
    else if (!same(pointsOf(a.good), points)) changes.push(c.changes.good);
    if (!b.tooBig.trim() || !b.tooSmall.trim()) block(c.warnings.noSize);
    else if (a.tooBig !== b.tooBig || a.tooSmall !== b.tooSmall) changes.push(c.changes.size);
    if (!same(a.examples, b.examples))
      changes.push(c.changes.examples(a.examples.length, b.examples.length));
  }
  LISTS.forEach(k => {
    const name = c[k].title;
    const a = requiredIn(was[k]);
    const b = requiredIn(now[k]);
    const old = new Map(was[k].map(x => [x.id, x]));
    const kept = now[k].filter(x => old.has(x.id));
    const removed = was[k].filter(x => !now[k].some(y => y.id === x.id));
    const added = now[k].filter(x => !old.has(x.id));
    const labels = (l: DraftCheck[]) => l.map(x => x.label).join("; ");
    if (a !== b) changes.push(c.changes.required(name, a, b));
    if (removed.length) changes.push(c.changes.removed(name, labels(removed)));
    if (added.length) changes.push(c.changes.added(name, labels(added)));
    kept.forEach(x => {
      const o = old.get(x.id)!;
      if (k === "manual" && o.who !== x.who) {
        changes.push(x.who === "person" ? c.changes.asked(x.label) : c.changes.worked(x.label));
      }
      if (o.label !== x.label || o.check !== x.check) {
        changes.push(c.changes.reworded(name, x.label));
      }
    });
    if (a === b && kept.some(x => old.get(x.id)!.required !== x.required)) {
      changes.push(c.changes.sameCount(name, b));
    }
    const order = was[k].filter(x => now[k].some(y => y.id === x.id)).map(x => x.id);
    if (order.join() !== kept.map(x => x.id).join()) changes.push(c.changes.order(name));
    if (b === 0) block(c.warnings.noneRequired(name));
  });
  if (requiredIn(now.manual) && !now.manual.some(x => x.required && x.who === "person")) {
    warnings.push(c.warnings.nobodyAsked);
  }
  LIMIT_NAMES.forEach(k => {
    const [lo, hi] = LIMIT_BOUNDS[k];
    const v = now.limits[k];
    if (!Number.isInteger(v) || v < lo || v > hi) block(c.warnings.range(c.limits[k], lo, hi));
    else if (v !== was.limits[k]) changes.push(c.changes.limit(c.limits[k], was.limits[k], v));
  });
  if (now.limits.evidenceMinPersonNotes > now.limits.evidenceMinSignals) {
    block(c.warnings.notesOverSources);
  }
  if (now.limits.candidateCards !== was.limits.candidateCards) {
    changes.push(now.limits.candidateCards ? c.changes.cardsOn : c.changes.cardsOff);
  }
  return { changes, warnings, blocked };
};

/** The body a save sends: page-only ids stay here, and a note check has no "who". */
export const bodyOf = (now: Draft, baseVersion: number) => {
  const one = ({ key, label, check, required }: DraftCheck): DecisionCheck => ({
    ...(key ? { key } : {}),
    label,
    check,
    required,
  });
  return {
    baseVersion,
    manual: now.manual.map(x => ({ ...one(x), who: x.who ?? ("agent" as const) })),
    notes: now.notes.map(one),
    limits: now.limits,
    ...(now.definitions
      ? { definitions: { ...now.definitions, good: pointsOf(now.definitions.good) } }
      : {}),
  };
};
