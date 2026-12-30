import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { expect } from "vitest";

/**
 * The one design-system guard engine, shared by every web app (admin, helpline). Each app has a
 * thin test that calls `runDesignGuard` with its source root, the files that DEFINE its styling
 * (exempt) and its baseline file. Rules and counting live here, in one place.
 */
export interface GuardOptions {
  /** Absolute path of the app's `src`. */
  srcRoot: string;
  /** Paths relative to `srcRoot`; a trailing `/` means a whole folder. */
  exempt: readonly string[];
  /** Absolute path of the app's baseline JSON. Leave it out for an app with no debt left: any
   *  bypass at all then fails, and there is no baseline file to raise. */
  baselineFile?: string;
  /** Shown in failure messages. */
  appName: string;
  /** Command that regenerates the baseline, shown in failure messages. Unused without a baseline. */
  updateCommand?: string;
}

type Rule = { id: string; css?: RegExp; tsx?: RegExp };

const NOT_BLACK = String.raw`(?!\s*0\s*,\s*0\s*,\s*0\s*,)(?!\s*var\()`;
// `(?!\s)` stops `\s*` backtracking to zero, which would let the lookahead after it pass on the
// space and count an allowed value (`var(..)`, `none`, `inherit`).
const RULES: Rule[] = [
  { id: "font-family", css: /font-family:\s*(?!\s)(?!var\(|inherit)/, tsx: /\bfontFamily\s*:/ },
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
  {
    id: "custom-shadow",
    css: /box-shadow:\s*(?!\s)(?!none|var\()/,
    tsx: /\bshadow-\[|\bboxShadow\s*:/,
  },
];

const FORM_TAGS = new Set(["button", "input", "select", "textarea"]);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : walk(path);
    return [path];
  });

const inScope = (rel: string, exempt: readonly string[]): boolean =>
  /\.(tsx|css|scss)$/.test(rel) &&
  !/\.(test|spec)\.tsx?$/.test(rel) &&
  !exempt.some(e => (e.endsWith("/") ? rel.startsWith(e) : rel === e));

const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/.test(line);

export const countBypasses = (
  srcRoot: string,
  exempt: readonly string[],
): Record<string, Record<string, number>> => {
  const out: Record<string, Record<string, number>> = {};
  for (const file of walk(srcRoot)) {
    const rel = relative(srcRoot, file);
    if (!inScope(rel, exempt)) continue;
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

/** Call inside an `it(...)`. Records the baseline when `UPDATE_DS_BASELINE` is set. */
export const runDesignGuard = (o: GuardOptions): void => {
  const actual = countBypasses(o.srcRoot, o.exempt);
  if (process.env.UPDATE_DS_BASELINE && o.baselineFile) {
    writeFileSync(
      o.baselineFile,
      `${JSON.stringify(sorted(Object.fromEntries(Object.entries(actual).map(([f, c]) => [f, sorted(c)]))), null, 2)}\n`,
    );
    return;
  }
  const base: Record<string, Record<string, number>> = o.baselineFile && existsSync(o.baselineFile)
    ? JSON.parse(readFileSync(o.baselineFile, "utf8"))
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
    `Use the design system instead: a theme token (colour, text size, radius, shadow), the shared ` +
      `component for the control, or ask the design-system owners to add what is missing. See ` +
      `libs/design-system/README.md. ${
        o.baselineFile
          ? `The ${o.appName} baseline may not be raised.`
          : `The ${o.appName} app has no baseline: it may have no bypass at all.`
      }`,
  ).toEqual([]);
  expect(
    stale,
    `You fixed some of these: lower the baseline so they cannot come back ` +
      `(${o.updateCommand}, then commit the baseline).`,
  ).toEqual([]);
};
