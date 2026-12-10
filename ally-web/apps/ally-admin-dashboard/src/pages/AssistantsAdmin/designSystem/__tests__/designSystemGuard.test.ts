import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { GOOD_BOTS_SURFACES, TOKEN_FILES } from "../scope";

import baseline from "./designSystemBaseline.json";
import nativeButtons from "./nativeButtonBaseline.json";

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

/** A surface is a folder (everything under it) or one file. */
const expand = (surface: string): string[] => {
  const path = join(SRC, surface);
  return statSync(path).isDirectory() ? walk(path) : [path];
};

export const countLiterals = (): Record<string, number> => {
  const out: Record<string, number> = {};
  const files = GOOD_BOTS_SURFACES.flatMap(expand);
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

/**
 * One system, no second one. These are hard bans, not a ratchet: Good Bots files import no Carbon
 * or Tailwind control, draw no Tailwind utility classes, and use no native form control (the v2
 * `Input`, `Textarea`, `Select`, `Combobox`, `DatePicker` and `TimePicker` are those). Native
 * `<button>`s are counted per file and may only go down. Read from the syntax tree, so a mention in
 * a comment or a string is not a use.
 */
const BANNED_MODULES = new Set([
  "@ally-ui-mono/ui-shared",
  "@carbon/react",
  "@components/button",
  "@components/input",
  "@components/tooltip",
]);
const NATIVE_FIELDS = new Set(["input", "select", "textarea"]);
const UTILITY =
  /^(?:flex|inline-flex|grid|hidden|block|inline-block|contents|absolute|relative|fixed|sticky|truncate|items-.+|justify-.+|gap-.+|space-[xy]-.+|-?[mp][xytblr]?-(?:\d|\[).*|[wh]-(?:\d|\[|full|screen|auto|fit).*|(?:min|max)-[wh]-.+|rounded(?:-.+)?|text-(?:xs|sm|base|lg|[2-9]?xl|left|center|right|(?:typography|primary|secondary|success|error|warning|support|black|white|gray|grey)(?:-.+)?)|bg-.+|border(?:-.+)?|font-(?:normal|medium|semibold|bold)|shadow(?:-.+)?|inset-.+|z-(?:\d|\[).*|overflow-.+|cursor-.+|(?:hover|focus|focus-visible|disabled|active|sm|md|lg|dark):.+)$/;

/** Tailwind utility classes among a className's words. */
export const utilityClasses = (className: string): string[] =>
  className.split(/\s+/).filter(word => word && UTILITY.test(word));

interface Used {
  imports: string[];
  tags: string[];
  classWords: string[];
}

/** What a file imports, which JSX tags it draws, and the string words inside its classNames. */
export const inspect = (rel: string, text: string): Used => {
  const source = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lineOf = (node: ts.Node) =>
    text.split("\n")[source.getLineAndCharacterOfPosition(node.getStart()).line] ?? "";
  const used: Used = { imports: [], tags: [], classWords: [] };
  const strings = (node: ts.Node): string[] => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node)) {
      return [
        node.head.text,
        ...node.templateSpans.flatMap(span => [...strings(span.expression), span.literal.text]),
      ];
    }
    const found: string[] = [];
    ts.forEachChild(node, child => {
      found.push(...strings(child));
    });
    return found;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!MARK.test(lineOf(node))) used.imports.push(node.moduleSpecifier.text);
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      !MARK.test(lineOf(node))
    ) {
      used.tags.push(node.tagName.getText(source));
    }
    if (ts.isJsxAttribute(node) && node.name.getText(source) === "className" && node.initializer) {
      if (!MARK.test(lineOf(node))) {
        used.classWords.push(...strings(node.initializer).flatMap(value => value.split(/\s+/)));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return used;
};

const scopedTsx = (): { rel: string; used: Used }[] =>
  GOOD_BOTS_SURFACES.flatMap(expand)
    .map(file => ({ rel: relative(SRC, file), file }))
    .filter(({ rel }) => rel.endsWith(".tsx") && !rel.endsWith(".test.tsx"))
    .map(({ rel, file }) => ({ rel, used: inspect(rel, readFileSync(file, "utf8")) }));

const isV2 = (rel: string) => rel.startsWith("components/v2/");

describe("Good Bots has one design system", () => {
  it("imports no Carbon or Tailwind control", () => {
    const found = scopedTsx().flatMap(({ rel, used }) =>
      used.imports.filter(m => BANNED_MODULES.has(m)).map(m => `${rel}: ${m}`),
    );
    expect(found, "Use the matching component from `@components/v2`.").toEqual([]);
  });

  it("draws no Tailwind utility classes", () => {
    const found = scopedTsx().flatMap(({ rel, used }) =>
      utilityClasses(used.classWords.join(" ")).map(c => `${rel}: ${c}`),
    );
    expect(found, "Give the element a class in the screen's CSS file, built from tokens.").toEqual(
      [],
    );
  });

  it("uses no native input, select or textarea outside components/v2", () => {
    const found = scopedTsx().flatMap(({ rel, used }) =>
      isV2(rel) ? [] : used.tags.filter(t => NATIVE_FIELDS.has(t)).map(t => `${rel}: <${t}>`),
    );
    expect(
      found,
      "Use `Input`, `Textarea`, `Select`, `Combobox`, `DatePicker` or `TimePicker`.",
    ).toEqual([]);
  });

  it("adds no native <button> outside components/v2", () => {
    const counts: Record<string, number> = {};
    for (const { rel, used } of scopedTsx()) {
      if (isV2(rel)) continue;
      const n = used.tags.filter(t => t === "button").length;
      if (n) counts[rel] = n;
    }
    if (process.env.UPDATE_DS_BASELINE) {
      writeFileSync(
        join(__dirname, "nativeButtonBaseline.json"),
        `${JSON.stringify(counts, null, 2)}\n`,
      );
      return;
    }
    const base = nativeButtons as Record<string, number>;
    const worse = Object.entries(counts)
      .filter(([file, n]) => n > (base[file] ?? 0))
      .map(([file, n]) => `${file}: ${n} native buttons (allowed ${base[file] ?? 0})`);
    expect(
      worse,
      'Use `<Button>` from `@components/v2` (variant "bare" for a tab, row or menu item the screen draws itself).',
    ).toEqual([]);
  });

  it("reads imports, tags and class words from the syntax tree, not from comments or strings", () => {
    const used = inspect(
      "x.tsx",
      [
        'import { Button } from "@ally-ui-mono/ui-shared";',
        '// a native <select> in a comment, and "flex" in a string',
        'export const A = () => <div className={`ally-card ${on ? "flex gap-2" : ""} p-3`}><input /></div>;',
        'export const B = "<select>";',
      ].join("\n"),
    );
    expect(used.imports).toEqual(["@ally-ui-mono/ui-shared"]);
    expect(used.tags).toEqual(["div", "input"]);
    expect(utilityClasses(used.classWords.join(" "))).toEqual(["flex", "gap-2", "p-3"]);
    expect(utilityClasses("ally-card ally-home__part bp-pill cp1-opt ds-row")).toEqual([]);
  });
});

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
    for (const s of GOOD_BOTS_SURFACES) expect(existsSync(join(SRC, s)), s).toBe(true);
  });
});
