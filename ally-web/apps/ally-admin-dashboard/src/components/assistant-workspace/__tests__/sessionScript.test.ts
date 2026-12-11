import { describe, expect, it } from "vitest";

import {
  addStep,
  blankScript,
  changeStep,
  changedFrom,
  forSaving,
  freshId,
  hasPractice,
  kindsFor,
  moveStep,
  problemPlace,
  removeStep,
} from "../session/sessionScript";

describe("session script drafts (SS1 S11)", () => {
  it("starts with a welcome, a question and where to get help", () => {
    expect(blankScript().steps.map(s => s.kind)).toEqual(["say", "ask", "safety"]);
  });

  it("adds a step before the safety step, with an id no other step has", () => {
    const script = addStep(addStep(blankScript(), "ask"), "plan");
    expect(script.steps.map(s => s.id)).toEqual(["welcome", "question", "ask", "plan", "help"]);
    expect(script.steps[3].fields).toEqual(["what", "when"]);
    expect(freshId("ask", [...script.steps, { id: "ask_2", kind: "ask", text: "" }])).toBe("ask_3");
  });

  it("drops the options a step's new kind doesn't use", () => {
    let script = changeStep(blankScript(), 1, { choices: ["Yes", "No"] });
    script = changeStep(script, 1, { kind: "rating", measure: "before" });
    expect(script.steps[1]).toEqual({
      id: "question",
      kind: "rating",
      text: "",
      measure: "before",
    });
    script = changeStep(script, 1, { kind: "plan" });
    expect(script.steps[1]).toEqual({
      id: "question",
      kind: "plan",
      text: "",
      fields: ["what", "when"],
    });
  });

  it("moves and removes steps, and never moves one past the ends", () => {
    const script = blankScript();
    expect(moveStep(script, 0, -1)).toBe(script);
    expect(moveStep(script, 0, 1).steps.map(s => s.id)).toEqual(["question", "welcome", "help"]);
    expect(removeStep(script, 1).steps.map(s => s.id)).toEqual(["welcome", "help"]);
  });

  it("names a problem's step, and saves without the sign-off or empty buttons", () => {
    expect(problemPlace("steps[2].text")).toBe(2);
    expect(problemPlace("title")).toBeNull();
    const signed = {
      ...changeStep(blankScript(), 1, { choices: ["Yes", " ", "No "] }),
      signedOff: { by: "Asha", at: "2026-12-08" },
    };
    const saving = forSaving(signed);
    expect("signedOff" in saving).toBe(false);
    expect(saving.steps[1].choices).toEqual(["Yes", "No"]);
    expect(changedFrom(signed, { ...signed, signedOff: null })).toBe(false);
    expect(changedFrom(signed, null)).toBe(true);
  });
});

describe("practice steps (Good Bots phase 5)", () => {
  it("offers the practice kind only while practice steps are available, or to a step that is one", () => {
    expect(kindsFor(false)).not.toContain("practice");
    expect(kindsFor(true)).toContain("practice");
    expect(kindsFor(false, "practice")).toContain("practice");
  });

  it("adds a practice step before the safety step: an empty character, realistic, four turns", () => {
    const script = addStep(blankScript(), "practice");
    expect(script.steps.map(s => s.kind)).toEqual(["say", "ask", "practice", "safety"]);
    expect(script.steps[2]).toEqual({
      id: "practice",
      kind: "practice",
      text: "",
      character: { name: "", brief: "" },
      difficulty: "realistic",
      turns: 4,
    });
    expect(hasPractice(script)).toBe(true);
    expect(hasPractice(blankScript())).toBe(false);
  });

  it("gives a step the practice parts when it becomes one, and takes them away when it stops", () => {
    let script = changeStep(blankScript(), 1, { kind: "practice" });
    expect(script.steps[1]).toMatchObject({ difficulty: "realistic", turns: 4 });
    script = changeStep(script, 1, { character: { name: "Ravi", brief: "Busy." }, turns: 6 });
    expect(script.steps[1]).toMatchObject({ character: { name: "Ravi" }, turns: 6 });
    script = changeStep(script, 1, { kind: "ask" });
    expect(script.steps[1]).toEqual({ id: "question", kind: "ask", text: "" });
  });

  it("saves a character's twists without blank lines, and no twists at all when none are left", () => {
    const withSnags = changeStep(addStep(blankScript(), "practice"), 2, {
      character: { name: "Ravi", brief: "Busy.", snags: [" New deadline ", "", "  "] },
    });
    expect(forSaving(withSnags).steps[2].character).toEqual({
      name: "Ravi",
      brief: "Busy.",
      snags: ["New deadline"],
    });
    const blank = changeStep(withSnags, 2, {
      character: { name: "Ravi", brief: "Busy.", snags: [""] },
    });
    expect(forSaving(blank).steps[2].character).toEqual({ name: "Ravi", brief: "Busy." });
  });
});
