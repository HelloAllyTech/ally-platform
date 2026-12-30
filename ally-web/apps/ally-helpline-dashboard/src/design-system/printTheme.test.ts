import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("printing with the dark theme saved", () => {
  it("turns the app's own dark palette on only outside print", () => {
    const css = readFileSync(join(__dirname, "../index.css"), "utf8");
    const wrapper = css.search(/@media not print\s*\{\s*html\.dark\s*\{/);
    expect(wrapper).toBeGreaterThan(-1);
    // The dark palette's first variable comes after the wrapper, not before it.
    expect(css.indexOf("--color-gray-50: 24 23 20")).toBeGreaterThan(wrapper);
    expect(css.match(/^\s*html\.dark\s*\{/gm)).toHaveLength(1);
  });
});
