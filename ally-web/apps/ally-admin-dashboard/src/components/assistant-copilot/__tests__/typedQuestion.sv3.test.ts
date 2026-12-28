import { describe, expect, it } from "vitest";

import "@constants";
// eslint-disable-next-line import/first
import { isTypedQuestion } from "../AssistantCopilotPanel";

// SV3-12 (E-18): a question typed while a card waits is not that card's answer.
describe("isTypedQuestion", () => {
  it("reads questions as questions", () => {
    for (const q of [
      "How do I clear the safety rules step?",
      "what does this mean",
      "ye kaise theek karun",
      "यह कैसे ठीक करूँ",
      "Is it live?",
    ])
      expect(isTypedQuestion(q)).toBe(true);
  });
  it("reads answers as answers", () => {
    for (const a of ["English and Hindi", "Hinglish", "हिंदी", "Adults only", "Both"])
      expect(isTypedQuestion(a)).toBe(false);
  });
});
