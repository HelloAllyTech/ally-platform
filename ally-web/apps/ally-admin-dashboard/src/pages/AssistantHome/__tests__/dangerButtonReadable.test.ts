import { readFileSync } from "fs";
import { resolve } from "path";

import { describe, expect, it } from "vitest";

/** The builder's own `.ally-btn--danger` rules, with what they set. */
const rules = () => {
  const css = readFileSync(resolve(__dirname, "../ui/scale.css"), "utf8");
  return [...css.matchAll(/([^{}]*\.ally-btn--danger[^{}]*)\{([^}]*)\}/g)].map(m => ({
    selector: m[1].trim(),
    body: m[2],
  }));
};

describe("Danger buttons on the builder (S-202)", () => {
  it("keep their label readable: red text never sits on core's red background", () => {
    // The outlined style set red text and left core's solid red behind it: "Delete list" was blank.
    const red = rules().filter(r => /(^|;)\s*color:\s*var\(--ally-danger\)/.test(r.body));
    expect(red.length).toBeGreaterThan(0);
    for (const r of red) expect(r.body).toMatch(/background:\s*var\(--ally-surface\)/);
  });

  it("stay light on hover, where core darkens the background", () => {
    const hover = rules().find(r => /:hover/.test(r.selector));
    expect(hover?.body).toMatch(/background:[^;]*var\(--ally-surface\)/);
  });
});
