import { describe, expect, it } from "vitest";

import "@constants";
import "@reducer/assistantCopilotReducer";

import { showPart } from "../AssistantCopilotPanel";

describe("showPart", () => {
  it("names a purpose in words, not its id", () => {
    expect(showPart("purpose", "enquiries")).toBe("Take enquiries");
  });

  it("shows a name pair as the name, with the chat name when it differs", () => {
    expect(showPart("name", { name: "Tutoring Bot", nameInChat: null })).toBe("Tutoring Bot");
    expect(showPart("name", { name: "Sunrise Tutoring", nameInChat: "Asha" })).toBe(
      "Sunrise Tutoring (in chat: Asha)",
    );
  });

  it("keeps everything else as before", () => {
    expect(showPart("tone", "warm")).toBe("warm");
    expect(showPart("suggestedQuestions", ["a", "b"])).toBe("a\nb");
    expect(showPart("introduction", "")).toBe("—");
  });
  it("SV3-53: names languages, never their codes", () => {
    expect(showPart("languages", "en")).toBe("English");
    expect(showPart("languages", ["en", "mr"])).toBe("English, Marathi");
  });
});
