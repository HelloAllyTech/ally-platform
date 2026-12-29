import { describe, expect, it } from "vitest";

import "@constants";
// eslint-disable-next-line import/first
import { choiceHelp, choiceLabel, kindOf } from "../fieldValue";

// SV3-9 (E-15): "Safety setting" was a text box holding `standard`, and choosing a pack moved
// Privacy to strict without a word.
describe("safetyPack on the form", () => {
  const field = {
    name: "safetyPack",
    value: "standard",
    hint: "standard | mental_health | medical | pharmacy | minors | legal_financial",
  } as never;
  it("is a choice in words", () => {
    expect(kindOf(field)).toBe("choice");
    expect(choiceLabel("safetyPack", "minors")).toBe("People under 18");
    expect(choiceLabel("privacyLevel", "standard")).toBe("Standard");
  });
  it("says when a pack also sets Privacy to Strict", () => {
    expect(choiceHelp("safetyPack", "minors")).toContain("Privacy to Strict");
    expect(choiceHelp("safetyPack", "standard")).toBeNull();
  });
});
