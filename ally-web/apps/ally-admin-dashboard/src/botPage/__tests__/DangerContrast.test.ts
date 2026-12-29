import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "../../utils/brandColour";
import { PRESETS } from "../look/presets";

/**
 * Error lines (an offline message, the character count over its limit) take the design system's
 * danger colour, which is lighter on a dark page. Each must read at 4.5:1 on every surface it sits
 * on, in both modes.
 */
const TOKENS = readFileSync(
  join(__dirname, "../../../../../libs/design-system/src/generated/tokens.css"),
  "utf8",
);
const dangerIn = (selector: string): string => {
  const block = TOKENS.slice(TOKENS.indexOf(selector));
  const match = /--ds-danger:\s*(#[0-9a-fA-F]{6})/.exec(block);
  if (!match) throw new Error(`no --ds-danger after ${selector}`);
  return match[1];
};

describe("the error text colour", () => {
  it.each(Object.entries(PRESETS))("reads on the dark surfaces of the %s preset", (_id, preset) => {
    const danger = dangerIn('[data-theme="dark"]');
    for (const surface of [preset.dark.bg, preset.dark.surface, preset.dark.tint]) {
      expect(contrastRatio(danger, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("reads on the Good Bots light surfaces", () => {
    const danger = dangerIn(":root");
    for (const surface of ["#FAF9F5", "#FFFFFF", "#F0EEE6"]) {
      expect(contrastRatio(danger, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
