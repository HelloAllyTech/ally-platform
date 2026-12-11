import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The Product Hub takes every colour and text size from the admin design tokens
 * (`tailwind.config.js`, themed for dark mode by `dark-mode.tailwind.js`), never from a raw
 * value. A raw `#0f62fe` looks right in light mode but never follows the theme, and drifts the
 * day a token changes. This guard fails on any raw value in a Hub source file.
 *
 * Use instead: `text-typography-900/700/500`, `bg-background-secondary`, `border-border-light`,
 * the Carbon-mapped families (`primary-500`, `success-500`, `warning-50`, `destructive-500`,
 * `gray-200`…), the type scale (`text-xs/sm/base/md/lg/xl/2xl/3xl`), `fill`/`stroke="currentColor"`
 * with a text class for icons, and `theme(colors.primary.500)` inside an arbitrary shadow. Black
 * elevation shadows (`rgba(0,0,0,…)`) are allowed: they are theme-neutral.
 *
 * A line that truly needs a raw value says why with `// tokens-ok: <reason>`.
 */
const HUB = join(__dirname, "..");
const OK = /tokens-ok:/;

const RULES: { id: string; re: RegExp }[] = [
  { id: "hex colour in a class", re: /\[#[0-9a-fA-F]{3,8}\]|_#[0-9a-fA-F]{3,8}\]/ },
  { id: "hex colour in a string", re: /["'`]#[0-9a-fA-F]{3,8}["'`]/ },
  { id: "rgb/hsl colour", re: /\b(?:rgba?|hsla?)\((?!\s*0\s*,\s*0\s*,\s*0\s*,)(?!\s*var\()/ },
  { id: "pixel text size", re: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/ },
  {
    id: "inline style colour",
    re: /\b(?:color|background|backgroundColor|borderColor|fill|stroke)\s*:\s*["'`]#/,
  },
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : walk(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });

export const rawValues = (): string[] =>
  walk(HUB).flatMap(file =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, i) =>
        OK.test(line)
          ? []
          : RULES.filter(r => r.re.test(line)).map(
              r => `${relative(HUB, file)}:${i + 1} ${r.id}: ${line.trim().slice(0, 120)}`,
            ),
      ),
  );

describe("Product Hub design tokens", () => {
  it("uses the admin design tokens, never a raw colour or pixel text size", () => {
    expect(
      rawValues(),
      "Use an admin design token instead (see the comment at the top of this test).",
    ).toEqual([]);
  });

  it("catches what it is meant to catch", () => {
    const hits = (line: string) => RULES.filter(r => r.re.test(line)).map(r => r.id);
    expect(hits('className="bg-[#f4f4f4]"')).toContain("hex colour in a class");
    expect(hits('className="shadow-[inset_0_-2px_0_#0f62fe]"')).toContain("hex colour in a class");
    expect(hits('stroke="#24a148"')).toContain("hex colour in a string");
    expect(hits('className="bg-[rgba(22,22,22,0.5)]"')).toContain("rgb/hsl colour");
    expect(hits('className="text-[13px]"')).toContain("pixel text size");
    expect(hits('className="shadow-[0_4px_12px_rgba(0,0,0,0.18)]"')).toEqual([]);
    expect(hits('className="bg-background-secondary text-sm"')).toEqual([]);
    expect(hits("// one person (#208) on two accounts")).toEqual([]);
  });
});
