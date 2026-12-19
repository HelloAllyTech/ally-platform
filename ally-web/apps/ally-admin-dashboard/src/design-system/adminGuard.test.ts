import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { GOOD_BOTS_SURFACES, TOKEN_FILES } from "../pages/AssistantsAdmin/designSystem/scope";

/**
 * The admin design system ratchet (docs: `design-system/README.md`).
 *
 * Every admin screen takes its colours, type, corners, shadows and controls from the one design
 * system: the Tailwind theme (`tailwind.config.js`), `styles.css` and the shared components. A
 * screen that writes its own value, or draws its own control, bypasses it, so one change to the
 * system no longer changes everything. This test counts those bypasses per file and rule.
 *
 * - A file may never have MORE than its recorded baseline, and a new file may have none.
 * - A file may never have FEWER than its baseline without the baseline being lowered, so fixed
 *   debt cannot creep back. Record it with `UPDATE_DS_BASELINE=1 npx vitest run adminGuard`.
 * - There is no per-line escape hatch. The files that define the system are listed in EXEMPT
 *   below and in CODEOWNERS; nothing else may hold a raw value.
 *
 * Good Bots screens have their own, stricter guard (`pages/AssistantsAdmin/designSystem`).
 */
const SRC = join(__dirname, "..");
const BASELINE = join(__dirname, "adminBaseline.json");

/** Files that DEFINE the system. Changing one needs the design-system owners (CODEOWNERS). */
const EXEMPT: readonly string[] = [
  ...TOKEN_FILES,
  "styles.css",
  "design-system/",
  "assets/",
  "vite-env.d.ts",
];

type Rule = { id: string; css?: RegExp; tsx?: RegExp };

const NOT_BLACK = String.raw`(?!\s*0\s*,\s*0\s*,\s*0\s*,)(?!\s*var\()`;
const RULES: Rule[] = [
  { id: "font-family", css: /font-family:\s*(?!var\(|inherit)/, tsx: /\bfontFamily\s*:/ },
  {
    id: "hex-colour",
    css: /#[0-9a-fA-F]{3,8}\b/,
    tsx: /["'`]#[0-9a-fA-F]{3,8}["'`]|\[#[0-9a-fA-F]{3,8}\]|_#[0-9a-fA-F]{3,8}\]/,
  },
  {
    id: "rgb-hsl-colour",
    css: new RegExp(String.raw`\b(?:rgba?|hsla?)\(${NOT_BLACK}`),
    tsx: new RegExp(String.raw`["'\x60](?:rgba?|hsla?)\(${NOT_BLACK}`),
  },
  {
    id: "pixel-text-size",
    css: /font-size:\s*[\d.]+(?:px|rem)/,
    tsx: /\btext-\[[\d.]+(?:px|rem)\]/,
  },
  {
    id: "custom-radius",
    css: /border-radius:\s*(?!0\b|var\(|50%|inherit|9999px)[\d.]+(?:px|rem)/,
    tsx: /\brounded(?:-[a-z]+)*-\[|\bborderRadius\s*:/,
  },
  { id: "custom-shadow", css: /box-shadow:\s*(?!none|var\()/, tsx: /\bshadow-\[|\bboxShadow\s*:/ },
];

const FORM_TAGS = new Set(["button", "input", "select", "textarea"]);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : walk(path);
    return [path];
  });

const inScope = (rel: string): boolean =>
  /\.(tsx|css|scss)$/.test(rel) &&
  !/\.(test|spec)\.tsx?$/.test(rel) &&
  !EXEMPT.some(e => (e.endsWith("/") ? rel.startsWith(e) : rel === e)) &&
  !GOOD_BOTS_SURFACES.some(s => (s.endsWith("/") ? rel.startsWith(s) : rel === s));

const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/.test(line);

export const countBypasses = (): Record<string, Record<string, number>> => {
  const out: Record<string, Record<string, number>> = {};
  for (const file of walk(SRC)) {
    const rel = relative(SRC, file);
    if (!inScope(rel)) continue;
    const text = readFileSync(file, "utf8");
    const isCss = !rel.endsWith(".tsx");
    const counts: Record<string, number> = {};
    for (const line of text.split("\n")) {
      if (isComment(line)) continue;
      for (const r of RULES) {
        if ((isCss ? r.css : r.tsx)?.test(line)) counts[r.id] = (counts[r.id] ?? 0) + 1;
      }
    }
    if (!isCss) {
      const source = ts.createSourceFile(
        rel,
        text,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const visit = (node: ts.Node): void => {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = node.tagName.getText(source);
          if (FORM_TAGS.has(tag)) counts[`raw-<${tag}>`] = (counts[`raw-<${tag}>`] ?? 0) + 1;
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    if (Object.keys(counts).length) out[rel] = counts;
  }
  return out;
};

const sorted = <T>(o: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

describe("the admin design system", () => {
  const actual = countBypasses();

  it("is not bypassed more than the recorded baseline, and the baseline is tight", () => {
    if (process.env.UPDATE_DS_BASELINE) {
      writeFileSync(
        BASELINE,
        `${JSON.stringify(sorted(Object.fromEntries(Object.entries(actual).map(([f, c]) => [f, sorted(c)]))), null, 2)}\n`,
      );
      return;
    }
    const base: Record<string, Record<string, number>> = existsSync(BASELINE)
      ? JSON.parse(readFileSync(BASELINE, "utf8"))
      : {};
    const worse: string[] = [];
    const stale: string[] = [];
    for (const file of new Set([...Object.keys(actual), ...Object.keys(base)])) {
      for (const id of new Set([
        ...Object.keys(actual[file] ?? {}),
        ...Object.keys(base[file] ?? {}),
      ])) {
        const a = actual[file]?.[id] ?? 0;
        const b = base[file]?.[id] ?? 0;
        if (a > b) worse.push(`${file}: ${id} ${a} (baseline ${b})`);
        if (a < b) stale.push(`${file}: ${id} ${a} (baseline ${b})`);
      }
    }
    expect(
      worse,
      "Use the design system instead: a theme token (colour, text size, radius, shadow), the shared " +
        "component for the control, or ask the design-system owners to add what is missing. See " +
        "design-system/README.md. The baseline may not be raised.",
    ).toEqual([]);
    expect(
      stale,
      "You fixed some of these: lower the baseline so they cannot come back " +
        "(UPDATE_DS_BASELINE=1 npx vitest run adminGuard, then commit adminBaseline.json).",
    ).toEqual([]);
  });
});
