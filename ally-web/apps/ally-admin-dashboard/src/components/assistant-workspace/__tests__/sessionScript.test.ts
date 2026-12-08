import { describe, expect, it } from "vitest";

import {
  addStep,
  blankScript,
  changeStep,
  changedFrom,
  forSaving,
  freshId,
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
