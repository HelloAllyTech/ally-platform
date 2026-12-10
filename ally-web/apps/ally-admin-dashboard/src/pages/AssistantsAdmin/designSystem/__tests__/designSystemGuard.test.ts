import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { GOOD_BOTS_SURFACES, TOKEN_FILES } from "../scope";

import baseline from "./designSystemBaseline.json";

/**
 * The ratchet behind docs/good-bots-design/design-system.md.
 *
 * Good Bots screens take every colour, radius, shadow and font from the tokens
 * (`components/v2/core/tokens.css`) and every control from `components/v2`. This test counts the
 * literals that bypass that, per file, and fails when a file has MORE than its recorded baseline
 * (or a new file has any). Old debt may stay until touched; it can never grow, and fixing it only
 * ever lowers the number: run `UPDATE_DS_BASELINE=1 npx vitest run designSystemGuard` to record it.
 */
const SRC = join(__dirname, "../../../..");
const MARK = /\/\*\s*ds-ok:[^*]+\*\/|\/\/\s*ds-ok:.*$/;

const RULES: { id: string; css?: RegExp; tsx?: RegExp }[] = [
  { id: "hex colour", css: /#[0-9a-fA-F]{3,8}\b/, tsx: /["'`]#[0-9a-fA-F]{3,8}["'`]/ },
  { id: "rgb/hsl colour", css: /\b(?:rgba?|hsla?)\(/, tsx: /["'`](?:rgba?|hsla?)\(/ },
  { id: "literal shadow", css: /box-shadow:\s*(?!\s)(?!none|var\()/ },
  { id: "literal radius", css: /border-radius:\s*(?!\s)(?!0\b|var\(|50%|inherit)[\d.]+px/ },
  { id: "font stack", css: /font-family:\s*(?!\s)(?!var\(|inherit)/ },
  // A `font:` shorthand that names its family on a later line, or a screen re-declaring the
  // typeface tokens for itself. Only tokens.css may say which typeface a Good Bots screen wears.
  {
    id: "font family keyword",
    css: /^(?!.*(?:font-family|var\(|\/\*|\*\/|^\s*\*)).*\b(?:ui-monospace|system-ui|sans-serif|monospace)\b/,
  },
  { id: "typeface token redeclared", css: /--ally-font-(?:serif|display|ui|label|mono)\s*:/ },
  { id: "inline font family", tsx: /fontFamily:\s*(?:["']|`(?!var\())/ },
  {
    id: "inline style colour",
    tsx: /style=\{\{[^}]*\b(?:color|background|backgroundColor|borderRadius|boxShadow)\s*:\s*(?!\s)(?![`"']?var\()/,
  },
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : walk(path);
    return [path];
  });

export const countLiterals = (): Record<string, number> => {
  const out: Record<string, number> = {};
  const files = GOOD_BOTS_SURFACES.flatMap(s => walk(join(SRC, s)));
  for (const file of files) {
    const rel = relative(SRC, file);
    if (TOKEN_FILES.includes(rel) || !/\.(css|tsx)$/.test(rel) || rel.endsWith(".test.tsx")) {
      continue;
    }
    // The showcase prints token values as data; its own styles are still checked.
    const isCss = rel.endsWith(".css");
    let n = 0;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (MARK.test(line)) continue;
      for (const r of RULES) {
        const re = isCss ? r.css : r.tsx;
        if (re?.test(line)) n += 1;
      }
    }
    if (n > 0) out[rel] = n;
  }
  return out;
};

describe("Good Bots design-system guard", () => {
  it("adds no raw colours, radii, shadows or font stacks outside the tokens", () => {
    const found = countLiterals();
    if (process.env.UPDATE_DS_BASELINE) {
      writeFileSync(
        join(__dirname, "designSystemBaseline.json"),
        `${JSON.stringify(found, null, 2)}\n`,
      );
      return;
    }
    const base = baseline as Record<string, number>;
    const worse = Object.entries(found)
      .filter(([file, n]) => n > (base[file] ?? 0))
      .map(([file, n]) => `${file}: ${n} literals (allowed ${base[file] ?? 0})`);
    expect(
      worse,
      "Use a token from components/v2/core/tokens.css or a component from components/v2 instead. " +
        "See docs/good-bots-design/design-system.md. If a literal is truly unavoidable, end the " +
        "line with `/* ds-ok: why */`.",
    ).toEqual([]);
  });

  it("covers surfaces that exist", () => {
    for (const s of GOOD_BOTS_SURFACES) expect(statSync(join(SRC, s)).isDirectory()).toBe(true);
  });
});
