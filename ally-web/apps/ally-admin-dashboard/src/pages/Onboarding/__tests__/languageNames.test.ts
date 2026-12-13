import { describe, expect, it } from "vitest";

import { BUILD_COPY } from "../create/copy";

/**
 * RX1 C2: every language a good bot can be set to (ally-be `chatbot/languages/language-registry.ts`)
 * reads as its name where a language is shown (Go live, the safety test, Test it), never as its code.
 */
const CODES = ["en", "hi", "hi-Latn", "hi-latn", "mr", "ta", "kn", "te", "bn"];

describe("language names (RX1 C2)", () => {
  it.each(CODES)("%s has a name", code => {
    expect(BUILD_COPY.form.languageNames[code]).toBeTruthy();
  });

  it("Hinglish is Hinglish in either spelling of its code", () => {
    expect(BUILD_COPY.form.languageNames["hi-Latn"]).toBe("Hinglish");
    expect(BUILD_COPY.form.languageNames["hi-latn"]).toBe("Hinglish");
  });
});
