import type { StrategyAnswerBody, StrategyQuestionFormat, StrategyQuestionView } from "@types";

import { copy } from "./copy";

/** "Something else" is capped by the server at this many characters. */
export const MAX_FREE_TEXT = 2000;

/** The formats the card can draw. Anything else falls back to pick one (spec §7.3). */
export const KNOWN_FORMATS: readonly StrategyQuestionFormat[] = [
  "pick_one",
  "pick_several",
  "rank",
  "this_vs_that",
  "scale",
  "allocate",
  "yes_no",
];

/** Points an allocate card spreads across its options. */
export const ALLOCATE_TOTAL = 100;

export const formatOf = (question: Pick<StrategyQuestionView, "format">): StrategyQuestionFormat =>
  (KNOWN_FORMATS as readonly string[]).includes(question.format)
    ? (question.format as StrategyQuestionFormat)
    : "pick_one";

/** The formats answered by choosing exactly one option. */
export const isSingleChoice = (format: StrategyQuestionFormat): boolean =>
  format === "pick_one" || format === "yes_no" || format === "this_vs_that";

/** What the owner has picked on a card so far, whatever its format. */
export interface StrategyCardDraft {
  /** pick_one, yes_no, this_vs_that. */
  optionId: string | null;
  /** pick_several, in the order picked. */
  optionIds: string[];
  /** rank: every option id, most important first. */
  order: string[];
  /** scale. */
  value: number | null;
  /** allocate: what was typed per option (a string, so a cleared box stays empty). */
  allocation: Record<string, string>;
  /** this_vs_that "how sure", 0–100. */
  confidence: number;
}

/** "How sure" starts in the middle: neither leaning nor certain until the owner moves it. */
export const DEFAULT_CONFIDENCE = 50;

export const initialDraft = (question: StrategyQuestionView): StrategyCardDraft => ({
  optionId: null,
  optionIds: [],
  order: question.options.map(o => o.id),
  value: null,
  allocation: Object.fromEntries(question.options.map(o => [o.id, ""])),
  confidence: DEFAULT_CONFIDENCE,
});

/** A scale's ends, with the server's defaults (1 to 5) when the card leaves them out. */
export const scaleBounds = (question: StrategyQuestionView): { min: number; max: number } => {
  const cfg = question.formatConfig ?? {};
  const min = Number.isFinite(cfg.min) ? Number(cfg.min) : 1;
  const max = Number.isFinite(cfg.max) ? Number(cfg.max) : 5;
  return max > min ? { min, max } : { min: 1, max: 5 };
};

/** A short whole-number scale draws as a row of buttons; anything else as a slider. */
export const scaleSteps = (question: StrategyQuestionView): number[] | null => {
  const { min, max } = scaleBounds(question);
  if (!Number.isInteger(min) || !Number.isInteger(max) || max - min > 10) return null;
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
};

/** An empty box counts as zero; anything that isn't a number is NaN. */
const pointsOf = (raw: string | number | undefined): number => {
  if (raw === undefined || raw === "") return 0;
  return Number(raw);
};

export const allocationTotal = (allocation: Record<string, string | number>): number =>
  Object.values(allocation).reduce<number>((sum, raw) => {
    const points = pointsOf(raw);
    return Number.isFinite(points) ? sum + points : sum;
  }, 0);

/** Pick or unpick an option; a pick past `maxPicks` is ignored. */
export const togglePick = (picked: string[], id: string, maxPicks?: number): string[] => {
  if (picked.includes(id)) return picked.filter(p => p !== id);
  if (maxPicks && picked.length >= maxPicks) return picked;
  return [...picked, id];
};

/** Move the item at `index` up (-1) or down (+1); out of range leaves the order as it was. */
export const moveItem = (order: string[], index: number, delta: -1 | 1): string[] => {
  const target = index + delta;
  if (index < 0 || index >= order.length || target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

/** Keys 1–9 choose the nth option; anything else is not a choice. */
export const keyToIndex = (key: string): number | null =>
  /^[1-9]$/.test(key) ? Number(key) - 1 : null;

export type BuildResult = { ok: true; body: StrategyAnswerBody } | { ok: false; error: string };

const fail = (error: string): BuildResult => ({ ok: false, error });

/**
 * The answer body for a card's Submit, shaped by its format (api.md `choice`), or why it can't be
 * sent yet. Mirrors the server's own check so a refusal is said on the card, not after a 400.
 */
export const buildAnswer = (
  question: StrategyQuestionView,
  draft: StrategyCardDraft,
): BuildResult => {
  const format = formatOf(question);
  const ids = new Set(question.options.map(o => o.id));
  const e = copy.questions.errors;
  switch (format) {
    case "pick_one":
    case "yes_no":
      return draft.optionId && ids.has(draft.optionId)
        ? { ok: true, body: { kind: "answer", choice: { optionId: draft.optionId } } }
        : fail(e.pickOne);
    case "this_vs_that": {
      if (!draft.optionId || !ids.has(draft.optionId)) return fail(e.pickOne);
      const sure = Math.min(100, Math.max(0, Math.round(draft.confidence)));
      return {
        ok: true,
        body: { kind: "answer", choice: { optionId: draft.optionId }, confidence: sure / 100 },
      };
    }
    case "pick_several": {
      const picked = draft.optionIds.filter(id => ids.has(id));
      if (!picked.length) return fail(e.pickSeveral);
      const max = question.formatConfig?.maxPicks;
      if (max && picked.length > max) return fail(e.tooMany(max));
      return { ok: true, body: { kind: "answer", choice: { optionIds: picked } } };
    }
    case "rank": {
      const complete =
        draft.order.length === ids.size &&
        new Set(draft.order).size === draft.order.length &&
        draft.order.every(id => ids.has(id));
      return complete
        ? { ok: true, body: { kind: "answer", choice: { order: [...draft.order] } } }
        : fail(e.rank);
    }
    case "scale": {
      const { min, max } = scaleBounds(question);
      const value = draft.value;
      return value !== null && Number.isFinite(value) && value >= min && value <= max
        ? { ok: true, body: { kind: "answer", choice: { value } } }
        : fail(e.scale);
    }
    case "allocate": {
      const allocation: Record<string, number> = {};
      for (const option of question.options) {
        const points = pointsOf(draft.allocation[option.id]);
        if (!Number.isFinite(points) || points < 0) return fail(e.allocateNegative);
        allocation[option.id] = points;
      }
      return Math.round(allocationTotal(allocation)) === ALLOCATE_TOTAL
        ? { ok: true, body: { kind: "answer", choice: { allocation } } }
        : fail(e.allocate);
    }
    default:
      return fail(e.pickOne);
  }
};

/** Validation for "Something else"; returns a message or null. */
export const validateFreeText = (text: string): string | null => {
  const trimmed = text.trim();
  if (!trimmed) return copy.questions.somethingElseEmpty;
  if (trimmed.length > MAX_FREE_TEXT) return copy.questions.somethingElseTooLong(MAX_FREE_TEXT);
  return null;
};

/** "Something else": a free-text-only answer, so `choice` is left out. */
export const buildFreeTextAnswer = (text: string): BuildResult => {
  const error = validateFreeText(text);
  return error ? fail(error) : { ok: true, body: { kind: "answer", freeText: text.trim() } };
};

export const NOT_SURE: StrategyAnswerBody = { kind: "not_sure" };
export const SKIP: StrategyAnswerBody = { kind: "skip" };
