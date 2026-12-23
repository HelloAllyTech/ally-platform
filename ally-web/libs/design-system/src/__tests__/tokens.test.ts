import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// @ts-expect-error: plain ES module, no types
import { generate, readTokens } from "../../tokens/build.mjs";

const GEN = join(__dirname, "../generated");
const tokens = readTokens();

/** Relative luminance and contrast ratio, as WCAG 2.x defines them. */
const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const colour = (name: string, theme: "light" | "dark"): string => {
  const t = tokens.color.tokens.find((x: { name: string }) => x.name === name);
  const v = typeof t.value === "string" ? t.value : t.value[theme];
  return v.replace(/^\{(.+)\}$/, (_: string, n: string) => colour(n, theme));
};

describe("design system tokens", () => {
  it("generated files are up to date with tokens.json (run npm run tokens:build)", () => {
    for (const [file, content] of Object.entries(generate())) {
      expect(readFileSync(join(GEN, file), "utf8"), `${file} is stale`).toBe(content);
    }
  });

  it("has unique token names across every family", () => {
    const names = ["color", "shadow", "spacing", "radius", "size", "duration", "easing"].flatMap(
      k => tokens[k].tokens.map((x: { name: string }) => x.name),
    );
    expect(names.length).toBe(new Set(names).size);
  });

  it("every colour has a value for both themes", () => {
    for (const t of tokens.color.tokens) {
      expect(typeof t.value === "object" && t.value.light && t.value.dark, t.name).toBeTruthy();
    }
  });

  const TEXT_ON: [string, string[]][] = [
    ["ink", ["paper", "surface", "sunken"]],
    ["ink-2", ["paper", "surface"]],
    ["muted", ["paper", "surface", "sunken"]],
    ["accent", ["paper", "surface", "accent-soft"]],
    ["success", ["success-bg", "surface"]],
    ["warning", ["warning-bg", "surface"]],
    ["danger", ["danger-bg", "surface"]],
    ["on-accent", ["accent"]],
    ["on-danger", ["danger"]],
    ["immersive-ink", ["immersive-bg", "immersive-surface"]],
    ["immersive-muted", ["immersive-bg", "immersive-surface"]],
    ["immersive-on-accent", ["immersive-accent"]],
    ["immersive-on-danger", ["immersive-danger"]],
  ];
  for (const theme of ["light", "dark"] as const) {
    it(`text meets WCAG AA 4.5:1 on its backgrounds in the ${theme} theme`, () => {
      const bad = TEXT_ON.flatMap(([fg, bgs]) =>
        bgs
          .map(bg => ({ fg, bg, ratio: contrast(colour(fg, theme), colour(bg, theme)) }))
          .filter(x => x.ratio < 4.5)
          .map(x => `${x.fg} on ${x.bg}: ${x.ratio.toFixed(2)}`),
      );
      expect(bad).toEqual([]);
    });

    it(`control borders meet 3:1 against paper and surface in the ${theme} theme`, () => {
      for (const bg of ["paper", "surface"]) {
        expect(
          contrast(colour("line-strong", theme), colour(bg, theme)),
          bg,
        ).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it("collapses every duration under prefers-reduced-motion", () => {
    const css = readFileSync(join(GEN, "tokens.css"), "utf8");
    const block = css.slice(css.indexOf("prefers-reduced-motion"));
    for (const d of tokens.duration.tokens) {
      expect(block, d.name).toContain(`--ds-${d.name}: 0.01ms`);
    }
  });
});

describe("components.css", () => {
  it("is the stylesheet the components' classes generate (run `npm run css:build` in libs/design-system)", async () => {
    // @ts-expect-error: plain ES module, no types
    const { buildComponentsCss } = await import("../../tokens/build-css.mjs");
    expect(readFileSync(join(GEN, "components.css"), "utf8")).toBe(await buildComponentsCss());
  });
});
