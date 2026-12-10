import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { COMPONENTS } from "../registry";
import { GOOD_BOTS_SURFACES } from "../scope";

/**
 * Keeps the Components view complete. `registry.test.tsx` covers what `components/v2` exports; this
 * covers everything else a Good Bots screen renders. It reads the surfaces in `scope.ts`, finds
 * each component a file imports from another module of the app and renders as `<Name`, and counts
 * the files that do. A component used by `MIN_FILES` or more files must have an entry in
 * `shared.tsx`. One used by a single file is part of that screen.
 */
const SRC = join(__dirname, "../../../..");
const MIN_FILES = 2;
/** The system itself: v2 is the registry's other test, and the tab's own files are not screens. */
const NOT_SCREENS = ["components/v2/", "pages/AssistantsAdmin/designSystem/"];

const BARE_ALIASES: Record<string, string> = {
  "@components": "components",
  "@pages": "pages",
  "@assets": "assets",
};
const PREFIX_ALIASES: [string, string][] = [
  ["@components/", "components/"],
  ["@pages/", "pages/"],
  ["@assets/", "assets/"],
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "__tests__" || name === "node_modules" ? [] : walk(path);
    }
    return /\.tsx$/.test(name) && !/\.(test|spec|stories)\./.test(name) ? [path] : [];
  });

/** The module an import points at, relative to `src/`; the package name for ui-shared; else null. */
const resolveModule = (from: string, spec: string): string | null => {
  if (spec.startsWith("@ally-ui-mono/")) return spec;
  let base: string | null = null;
  if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else if (spec in BARE_ALIASES) base = join(SRC, BARE_ALIASES[spec]);
  else {
    const hit = PREFIX_ALIASES.find(([prefix]) => spec.startsWith(prefix));
    if (hit) base = join(SRC, hit[1] + spec.slice(hit[0].length));
  }
  if (!base) return null; // a package from node_modules
  const candidates = [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")];
  const found = candidates.find(c => existsSync(c) && statSync(c).isFile());
  return found ? relative(SRC, found) : null;
};

const IMPORT = /import\s+(type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["']([^"']+)["']/g;

/** `Name@module` → the files that render it. */
const scan = (): Map<string, Set<string>> => {
  const uses = new Map<string, Set<string>>();
  const roots = GOOD_BOTS_SURFACES.map(s => join(SRC, s.replace(/\/$/, "")));
  const files = roots.filter(existsSync).flatMap(r => (statSync(r).isDirectory() ? walk(r) : [r]));
  for (const file of files) {
    const rel = relative(SRC, file);
    if (NOT_SCREENS.some(p => rel.startsWith(p))) continue;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(IMPORT)) {
      const [, typeOnly, defaultName, named = "", spec] = m;
      if (typeOnly) continue;
      const mod = resolveModule(file, spec);
      if (!mod || mod.startsWith("components/v2/")) continue;
      const bindings: { exported: string; local: string }[] = [];
      if (defaultName) bindings.push({ exported: defaultName, local: defaultName });
      for (const part of named.split(",")) {
        const [exported, local = exported] = part.trim().split(/\s+as\s+/);
        if (exported && !exported.startsWith("type ")) bindings.push({ exported, local });
      }
      for (const { exported, local } of bindings) {
        if (!/^[A-Z]\w*$/.test(local)) continue;
        if (!new RegExp(`(?<![\\w.])<${local}(?=[\\s/>])`).test(text)) continue;
        const key = `${exported}@${mod}`;
        if (!uses.has(key)) uses.set(key, new Set());
        uses.get(key)!.add(rel);
      }
    }
  }
  return uses;
};

const shared = COMPONENTS.filter(c => c.file);

describe("design-system coverage of everything screens render", () => {
  it("lists each component two or more Good Bots files render", () => {
    const listed = new Set<string>();
    for (const c of shared) {
      for (const file of [c.file!, ...(c.alsoFiles ?? [])]) listed.add(`${c.name}@${file}`);
    }
    const missing = [...scan()]
      .filter(([key, files]) => files.size >= MIN_FILES && !listed.has(key))
      .map(([key, files]) => `${key}  (${files.size} files, e.g. ${[...files][0]})`)
      .sort();
    expect(
      missing,
      "Add each to SHARED_COMPONENTS in designSystem/shared.tsx: `name` is the export, `file` the module the screens import it from. A live sample if it can run alone, else a `usedIn`.",
    ).toEqual([]);
  });

  it("has no entry for a component that is gone", () => {
    const stale = shared
      .filter(c => !c.file!.startsWith("@"))
      .filter(c => {
        const path = join(SRC, c.file!);
        if (!existsSync(path)) return true;
        const text = readFileSync(path, "utf8");
        // A barrel that re-exports a whole folder (`export * from "./svg"`) never names it.
        return !new RegExp(`\\b${c.name}\\b`).test(text) && !/export\s+\*\s+from/.test(text);
      })
      .map(c => `${c.name}@${c.file}`);
    expect(stale).toEqual([]);
  });

  it("lists nothing twice", () => {
    const keys = shared.map(c => `${c.name}@${c.file}`);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });
});
