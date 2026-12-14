import { describe, expect, it } from "vitest";

import { countedBehaviourOptions, pruneCountedBehaviourIds } from "../countedBehaviours";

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
