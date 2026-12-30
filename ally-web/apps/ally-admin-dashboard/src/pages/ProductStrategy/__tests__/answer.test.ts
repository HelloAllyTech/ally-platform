import { describe, expect, it } from "vitest";

import type { StrategyQuestionView } from "@types";

import { questionOf } from "./fixtures";
import {
  MAX_FREE_TEXT,
  NOT_SURE,
  SKIP,
  allocationTotal,
  buildAnswer,
  buildFreeTextAnswer,
  formatOf,
  initialDraft,
  keyToIndex,
  moveItem,
  scaleBounds,
  scaleSteps,
  togglePick,
} from "../answer";
import { copy } from "../copy";

const e = copy.questions.errors;

const draftFor = (
  question: StrategyQuestionView,
  patch: Partial<ReturnType<typeof initialDraft>>,
) => ({
  ...initialDraft(question),
  ...patch,
});

describe("the answer a card sends, per format (api.md `choice`)", () => {
  it("pick one sends the option id, and refuses until one is picked", () => {
    const question = questionOf();
    expect(buildAnswer(question, initialDraft(question))).toEqual({ ok: false, error: e.pickOne });
    expect(buildAnswer(question, draftFor(question, { optionId: "b" }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionId: "b" } },
    });
  });

  it("refuses an option that is not on the card", () => {
    const question = questionOf();
    expect(buildAnswer(question, draftFor(question, { optionId: "zzz" })).ok).toBe(false);
  });

  it("yes/no sends the option id", () => {
    const question = questionOf({
      format: "yes_no",
      options: [
        { id: "yes", label: "Yes" },
        { id: "no", label: "No" },
      ],
    });
    expect(buildAnswer(question, draftFor(question, { optionId: "no" }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionId: "no" } },
    });
  });

  it("this-or-that sends the option and how sure, as 0–1", () => {
    const question = questionOf({
      format: "this_vs_that",
      options: questionOf().options.slice(0, 2),
    });
    expect(initialDraft(question).confidence).toBe(50);
    expect(buildAnswer(question, draftFor(question, { optionId: "a", confidence: 80 }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionId: "a" }, confidence: 0.8 },
    });
    // The slider's ends are clamped.
    expect(buildAnswer(question, draftFor(question, { optionId: "a", confidence: 140 }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionId: "a" }, confidence: 1 },
    });
  });

  it("pick several sends every picked id, at least one, at most maxPicks", () => {
    const question = questionOf({ format: "pick_several", formatConfig: { maxPicks: 2 } });
    expect(buildAnswer(question, initialDraft(question))).toEqual({
      ok: false,
      error: e.pickSeveral,
    });
    expect(buildAnswer(question, draftFor(question, { optionIds: ["c", "a"] }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionIds: ["c", "a"] } },
    });
    expect(buildAnswer(question, draftFor(question, { optionIds: ["a", "b", "c"] }))).toEqual({
      ok: false,
      error: e.tooMany(2),
    });
  });

  it("rank sends every option id in the owner's order", () => {
    const question = questionOf({ format: "rank" });
    const start = initialDraft(question);
    expect(start.order).toEqual(["a", "b", "c"]);
    // Untouched, the card's own order is still a complete ranking.
    expect(buildAnswer(question, start)).toEqual({
      ok: true,
      body: { kind: "answer", choice: { order: ["a", "b", "c"] } },
    });
    const moved = moveItem(moveItem(start.order, 2, -1), 1, -1);
    expect(moved).toEqual(["c", "a", "b"]);
    expect(buildAnswer(question, { ...start, order: moved })).toEqual({
      ok: true,
      body: { kind: "answer", choice: { order: ["c", "a", "b"] } },
    });
    // A ranking that drops or repeats an option is refused.
    expect(buildAnswer(question, { ...start, order: ["a", "a", "b"] })).toEqual({
      ok: false,
      error: e.rank,
    });
    expect(buildAnswer(question, { ...start, order: ["a", "b"] }).ok).toBe(false);
  });

  it("scale sends the value inside the card's range (1 to 5 by default)", () => {
    const question = questionOf({ format: "scale", options: [] });
    expect(scaleBounds(question)).toEqual({ min: 1, max: 5 });
    expect(buildAnswer(question, initialDraft(question))).toEqual({ ok: false, error: e.scale });
    expect(buildAnswer(question, draftFor(question, { value: 4 }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { value: 4 } },
    });
    const wide = questionOf({ format: "scale", options: [], formatConfig: { min: 0, max: 10 } });
    expect(buildAnswer(wide, draftFor(wide, { value: 11 })).ok).toBe(false);
  });

  it("draws a short whole-number scale as steps and a long one as a slider", () => {
    expect(scaleSteps(questionOf({ format: "scale", formatConfig: { min: 1, max: 5 } }))).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(
      scaleSteps(questionOf({ format: "scale", formatConfig: { min: 0, max: 100 } })),
    ).toBeNull();
  });

  it("allocate sends the points per option only when they add up to 100", () => {
    const question = questionOf({ format: "allocate" });
    expect(buildAnswer(question, initialDraft(question))).toEqual({ ok: false, error: e.allocate });
    expect(
      buildAnswer(question, draftFor(question, { allocation: { a: "50", b: "30", c: "10" } })),
    ).toEqual({ ok: false, error: e.allocate });
    // An empty box counts as zero.
    expect(
      buildAnswer(question, draftFor(question, { allocation: { a: "70", b: "30", c: "" } })),
    ).toEqual({
      ok: true,
      body: { kind: "answer", choice: { allocation: { a: 70, b: 30, c: 0 } } },
    });
    expect(
      buildAnswer(question, draftFor(question, { allocation: { a: "120", b: "-20", c: "0" } })),
    ).toEqual({ ok: false, error: e.allocateNegative });
  });

  it("totals what was typed, empty boxes as zero", () => {
    expect(allocationTotal({ a: "40", b: "", c: "25" })).toBe(65);
    expect(allocationTotal({ a: 60, b: 40 })).toBe(100);
  });

  it("an unknown format falls back to pick one", () => {
    const question = questionOf({ format: "spectrum_map" });
    expect(formatOf(question)).toBe("pick_one");
    expect(buildAnswer(question, draftFor(question, { optionId: "a" }))).toEqual({
      ok: true,
      body: { kind: "answer", choice: { optionId: "a" } },
    });
  });
});

describe("Something else, Not sure and Skip", () => {
  it("sends free text with no choice, trimmed, up to 2000 characters", () => {
    expect(buildFreeTextAnswer("  Neither: start with clinics.  ")).toEqual({
      ok: true,
      body: { kind: "answer", freeText: "Neither: start with clinics." },
    });
    expect(buildFreeTextAnswer("   ")).toEqual({
      ok: false,
      error: copy.questions.somethingElseEmpty,
    });
    expect(buildFreeTextAnswer("x".repeat(MAX_FREE_TEXT)).ok).toBe(true);
    expect(buildFreeTextAnswer("x".repeat(MAX_FREE_TEXT + 1))).toEqual({
      ok: false,
      error: copy.questions.somethingElseTooLong(MAX_FREE_TEXT),
    });
  });

  it("Not sure and Skip are answer kinds with nothing else", () => {
    expect(NOT_SURE).toEqual({ kind: "not_sure" });
    expect(SKIP).toEqual({ kind: "skip" });
  });
});

describe("picking and ordering", () => {
  it("toggles a pick and ignores one past maxPicks", () => {
    expect(togglePick([], "a")).toEqual(["a"]);
    expect(togglePick(["a"], "a")).toEqual([]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["a", "b"]);
    expect(togglePick(["a", "b"], "b", 2)).toEqual(["a"]);
  });

  it("moves an item up or down and leaves the ends alone", () => {
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("reads keys 1–9 as option indexes", () => {
    expect(keyToIndex("1")).toBe(0);
    expect(keyToIndex("9")).toBe(8);
    expect(keyToIndex("0")).toBeNull();
    expect(keyToIndex("a")).toBeNull();
  });
});
