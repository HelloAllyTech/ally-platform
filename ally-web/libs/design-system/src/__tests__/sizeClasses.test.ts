import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A size class with no rule in the generated CSS does nothing, silently: `w-ds-control` was
 * used by every medium icon-only Button while only `h-ds-control` existed, so the buttons were
 * 24px wide (a 40px-tall sliver). Every ds width/height class a component names must exist.
 */
const COMPONENTS = join(__dirname, "..", "components");
const CSS = readFileSync(join(__dirname, "..", "generated", "components.css"), "utf8");
const SIZE_CLASS = /(?<![\w:-])((?:[a-z]+(?:-[a-z]+)?:)*)(?:min-|max-)?[wh]-ds-[a-z0-9-]+/g;

describe("ds size classes", () => {
  it("every w-ds-*, h-ds-*, min-/max- variant used by a component has a CSS rule", () => {
    const missing: string[] = [];
    for (const file of readdirSync(COMPONENTS).filter(f => f.endsWith(".tsx"))) {
      const source = readFileSync(join(COMPONENTS, file), "utf8");
      for (const match of source.matchAll(SIZE_CLASS)) {
        const cls = match[0];
        // A variant prefix is escaped in the stylesheet: `max-md:min-h-x` is `.max-md\:min-h-x`.
        if (!CSS.includes(`.${cls.replace(/:/g, "\\:")}`)) missing.push(`${file}: ${cls}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });
});
