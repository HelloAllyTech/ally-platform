import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * PLAN §9.15: body text ≥ 7:1 in all three reader themes, and every other pairing
 * at least WCAG AA. Read straight from book.css so a palette edit can't skip it.
 */
const css = readFileSync(join(__dirname, "..", "book.css"), "utf8");

const themeTokens = (theme: string): Record<string, string> => {
  const start = css.indexOf(`[data-reader-theme="${theme}"],`);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--reader-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each(["light", "sepia", "dark"])("%s theme contrast", theme => {
  const t = themeTokens(theme);

  it("body ink ≥ 7:1 on the page and on cards", () => {
    expect(contrast(t.ink, t.bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.ink, t.surface)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.ink, t.raised)).toBeGreaterThanOrEqual(7);
  });
  it("secondary text ≥ 4.5:1 everywhere it sits", () => {
    expect(contrast(t["ink-soft"], t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["ink-soft"], t.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it("links and the accent ≥ 4.5:1, including on the accent wash", () => {
    expect(contrast(t.accent, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accent, t["accent-wash"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["on-accent"], t.accent)).toBeGreaterThanOrEqual(4.5);
  });
  it("the AI mark ≥ 4.5:1", () => {
    expect(contrast(t.ai, t.bg)).toBeGreaterThanOrEqual(4.5);
  });
  it("control borders ≥ 3:1 (non-text contrast)", () => {
    expect(contrast(t.control, t.bg)).toBeGreaterThanOrEqual(3);
  });
  it("search highlight keeps ink readable", () => {
    expect(contrast(t.ink, t.mark)).toBeGreaterThanOrEqual(4.5);
  });
});
