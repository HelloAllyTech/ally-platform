import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

type Token = { name: string; value: { light: string; dark: string } };
const tokens: Token[] = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../libs/design-system/tokens/tokens.json"), "utf8"),
).color.tokens;

const hex = (name: string, mode: "light" | "dark") => {
  const token = tokens.find(t => t.name === name);
  if (!token) throw new Error(`no token ${name}`);
  return token.value[mode];
};

const luminance = (color: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Pairs the helpline draws as text on a surface: the streak card, the legal pages, the error cards.
const PAIRS: [string, string][] = [
  ["ink", "paper"],
  ["ink-2", "paper"],
  ["ink-2", "surface"],
  ["muted", "paper"],
  ["muted", "surface"],
  ["muted", "sunken"],
  ["ink-2", "sunken"],
  ["accent-text", "paper"],
  ["accent-text", "surface"],
  ["accent-text", "accent-soft"],
  ["on-accent", "accent"],
];

describe("helpline text contrast, light and dark", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const [fg, bg] of PAIRS) {
      it(`${fg} on ${bg} is at least 4.5:1 in ${mode}`, () => {
        expect(ratio(hex(fg, mode), hex(bg, mode))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
