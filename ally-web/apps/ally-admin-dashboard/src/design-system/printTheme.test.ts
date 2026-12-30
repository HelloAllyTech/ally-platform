import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");

describe("printing with the dark theme saved", () => {
  it("applies the dark Tailwind palette only outside print", () => {
    const plugin = readFileSync(join(ROOT, "dark-mode.tailwind.js"), "utf8");
    expect(plugin).toMatch(/"@media not print":\s*\{\s*"html\.dark"/);
  });

  it("paints the dark page ground only outside print", () => {
    const css = readFileSync(join(ROOT, "src/styles.css"), "utf8");
    expect(css).toMatch(/@media not print\s*\{\s*html\.dark,\s*html\.dark body\s*\{/);
  });
});
