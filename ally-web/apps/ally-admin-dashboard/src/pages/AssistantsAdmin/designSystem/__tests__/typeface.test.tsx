import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const TOKENS_CSS = readFileSync(
  join(__dirname, "../../../../components/good-bots/legacy/tokens.css"),
  "utf8",
);

/** The Good Bots look's own block: from its selector to the end of its first rule. */
const goodBotsBlock = () => {
  const start = TOKENS_CSS.indexOf(".ally-v2.ally-gb {");
  return TOKENS_CSS.slice(start, TOKENS_CSS.indexOf("}", start));
};

describe("the Good Bots typeface", () => {
  it("is named once, and display, UI and label all point at it", () => {
    const block = goodBotsBlock();
    expect(block).toMatch(/--ally-font-serif:\s*"Newsreader"/);
    for (const role of ["display", "ui", "label"]) {
      expect(block).toMatch(new RegExp(`--ally-font-${role}:\\s*var\\(--ally-font-serif\\)`));
    }
  });

  it("is not set again by the builder look or the preview stage", () => {
    const sources = [
      "../../../../components/assistant-workspace/workspace.css",
      "../../../Onboarding/draftTest.css",
    ].map(p => readFileSync(join(__dirname, p), "utf8"));
    for (const css of sources) expect(css).not.toMatch(/--ally-font-[a-z]+\s*:/);
  });
});
