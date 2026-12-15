import { describe, expect, it } from "vitest";

import {
  countedBehaviourOptions,
  pruneCountedBehaviourIds,
  setBehaviourStates,
  statesCountingBehaviour,
} from "../countedBehaviours";

const LABELS = { shouldDo: "should do", shouldNotDo: "should not do" };

const ROWS = [
  {
    category: "SHOULD_DO",
    behaviors: [
      { id: "b-reflect", name: "Reflected feelings" },
      { id: "b-validate", name: "Validated experience" },
    ],
  },
  { category: "SHOULD_NOT_DO", behaviors: [{ id: "b-judge", name: "Judged the caller" }] },
  // The same behaviour in a second row is offered once.
  { category: "SHOULD_DO", behaviors: [{ id: "b-reflect", name: "Reflected feelings" }] },
];

describe("countedBehaviourOptions", () => {
  it("lists each behaviour once, labelled with its category", () => {
    expect(countedBehaviourOptions(ROWS, LABELS)).toEqual([
      { id: "b-reflect", label: "Reflected feelings (should do)" },
      { id: "b-validate", label: "Validated experience (should do)" },
      { id: "b-judge", label: "Judged the caller (should not do)" },
    ]);
  });

  it("copes with no rows, empty rows and bare id strings", () => {
    expect(countedBehaviourOptions(undefined, LABELS)).toEqual([]);
    expect(countedBehaviourOptions([{ category: "SHOULD_DO" }], LABELS)).toEqual([]);
    expect(countedBehaviourOptions([{ behaviors: ["b-1"] }], LABELS)).toEqual([
      { id: "b-1", label: "b-1" },
    ]);
  });
});

describe("pruneCountedBehaviourIds", () => {
  it("drops ids no row uses and de-duplicates", () => {
    const [state] = pruneCountedBehaviourIds(
      [{ id: "s", countedBehaviorIds: ["b-reflect", "b-gone", "b-reflect"] }],
      ROWS,
    )!;
    expect(state.countedBehaviorIds).toEqual(["b-reflect"]);
  });

  it("removes a list that ends up empty, so every behaviour counts", () => {
    const [state] = pruneCountedBehaviourIds([{ id: "s", countedBehaviorIds: ["b-gone"] }], ROWS)!;
    expect(state).toEqual({ id: "s" });
  });

  it("leaves states without a list, and an untouched list, as they are", () => {
    const untouched = { id: "a", countedBehaviorIds: ["b-judge"] };
    const plain = { id: "b" };
    const result = pruneCountedBehaviourIds([untouched, plain], ROWS)!;
    expect(result[0]).toBe(untouched);
    expect(result[1]).toBe(plain);
    expect(pruneCountedBehaviourIds(undefined, ROWS)).toBeUndefined();
  });
});

describe("per-behaviour states in the rubric (Ankita, 2026-12-15)", () => {
  const states = [
    { id: "s1", name: "Guarded" },
    { id: "s2", name: "Opening up", countedBehaviorIds: ["b1"] },
    { id: "s3", name: "Ready to end", countedBehaviorIds: ["b1", "b2"] },
  ];
  const all = ["b1", "b2", "b3"];

  it("lists the states a behaviour counts in, empty meaning all", () => {
    expect(statesCountingBehaviour(states, "b1")).toEqual(["s1", "s2", "s3"]);
    expect(statesCountingBehaviour(states, "b2")).toEqual(["s1", "s3"]);
    expect(statesCountingBehaviour(states, "b3")).toEqual(["s1"]);
  });

  it("adds and removes one behaviour without touching the others", () => {
    const { states: next, blocked } = setBehaviourStates(states, "b2", ["s2"], all);
    expect(blocked).toEqual([]);
    expect(next[0].countedBehaviorIds).toEqual(["b1", "b3"]);
    expect(next[1].countedBehaviorIds).toEqual(["b1", "b2"]);
    expect(next[2].countedBehaviorIds).toEqual(["b1"]);
  });

  it("goes back to all-count when a state names every behaviour", () => {
    const { states: next } = setBehaviourStates(states, "b3", ["s1", "s3"], all);
    expect(next[2].countedBehaviorIds).toBeUndefined();
  });

  it("never leaves a state counting nothing", () => {
    const { states: next, blocked } = setBehaviourStates(states, "b1", ["s1", "s3"], all);
    expect(blocked).toEqual(["Opening up"]);
    expect(next[1].countedBehaviorIds).toEqual(["b1"]);
  });
});
