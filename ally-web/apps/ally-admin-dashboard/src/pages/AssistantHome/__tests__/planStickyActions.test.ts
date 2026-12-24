import { readFileSync } from "fs";
import { resolve } from "path";

import { describe, expect, it } from "vitest";

/** The `.ally-plan__actions--top` rules, the base one and any in media queries. */
const rules = () => {
  const css = readFileSync(resolve(__dirname, "../plan/plan.css"), "utf8");
  return [...css.matchAll(/\.ally-plan__actions--top\s*\{([^}]*)\}/g)].map(m => m[1]);
};

describe("Template sheet's pinned buttons (S-168)", () => {
  it("paint nothing above themselves, so the lead's last line isn't covered", () => {
    // A `box-shadow: 0 -32px` painted the sheet colour 32px up, over the lead right above the bar.
    for (const body of rules()) expect(body).not.toMatch(/box-shadow/);
  });

  it("stick at the panel's own top edge, over its padding, at both widths", () => {
    const tops = rules()
      .map(body => body.match(/top:\s*([^;]+);/)?.[1].trim())
      .filter(Boolean);
    expect(tops).toEqual([
      "calc(-1 * var(--ally-space-5))", // the panel's padding, wide
      "calc(-1 * var(--ally-space-4))", // and up to 959px
    ]);
  });
});
