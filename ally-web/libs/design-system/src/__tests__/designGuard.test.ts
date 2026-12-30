import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { countBypasses } from "../../guard/designGuard";

const root = mkdtempSync(join(tmpdir(), "design-guard-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const count = (declaration: string) => {
  writeFileSync(join(root, "a.css"), `.a {\n  ${declaration};\n}\n`);
  return countBypasses(root, [])["a.css"] ?? {};
};

describe("design guard CSS rules", () => {
  it.each([
    "font-family: var(--ds-font-serif)",
    "font-family:var(--ds-font-serif)",
    "font-family: inherit",
    "box-shadow: var(--ds-shadow-float)",
    "box-shadow:var(--ds-shadow-float)",
    "box-shadow: none",
    "box-shadow: none !important",
  ])("allows %s", declaration => {
    expect(count(declaration)).toEqual({});
  });

  it.each([
    ["font-family: Arial, sans-serif", "font-family"],
    ['font-family:"Geist"', "font-family"],
    ["box-shadow: 0 0 4px black", "custom-shadow"],
    ["box-shadow:inset 3px 0 0 var(--x)", "custom-shadow"],
  ])("counts %s", (declaration, id) => {
    expect(count(declaration)).toEqual({ [id]: 1 });
  });
});
