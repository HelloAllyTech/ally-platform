import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * FX17 A guard: every admin route that writes to more than one bot is behind `@ConfirmedAction`.
 *
 * Read from the source, so a new route is checked the day it's written:
 *
 * 1. **By shape.** A write route (POST, PUT, PATCH, DELETE) whose body or query DTO names many bots
 *    (`chatbotIds`, `all`) or a dry run (`dryRun`) is a bulk write, unless it's listed below as a
 *    read that happens to be a POST.
 * 2. **By name.** The bulk writes found by reading the services (FX17 A) are listed, so a rename
 *    or a DTO change can't drop one silently.
 * 3. **By SQL.** Every `UPDATE chatbots` whose WHERE isn't one bot (`id = $n`) must be listed in
 *    `BULK_SQL` with the route that reaches it (which must be confirmed) or why no route does.
 */

const SRC = join(__dirname, '..', '..', '..');

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === 'node_modules' || name === 'test' || name === '__tests__')
        continue;
      walk(path, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) {
      out.push(path);
    }
  }
  return out;
};

const FILES = walk(SRC);
const rel = (p: string) => relative(SRC, p);

/** Bulk-shaped write routes that aren't bulk writes to bots, and why. */
const NOT_BULK_BOT_WRITES: Record<string, string> = {
  'llm/router/recipe/recipe-admin.controller.ts#plan': 'a read: counts only',
  'llm/router/recipe/recipe-admin.controller.ts#run':
    'rehearses on copies; never converts (FX17 A)',
  'knowledge-base/controller/kb-book-migration.controller.ts#dryRun':
    'a read: cut again in memory, no writes',
  'learn/controller/learn.controller.ts#stageDirectorBulkSwitch':
    'Learn simulations, not bots; dry run by default',
  'product-opportunities/item/roadmap-item.controller.ts#markRead':
    "the caller's own notifications",
};

/** The bulk writes FX17 A found by reading the services. Each must be confirmed. */
const KNOWN_BULK_ROUTES = [
  'llm/router/recipe/recipe-admin.controller.ts#convert',
  'bot-draft/safety-pack/releases/safety-pack-release.controller.ts#release',
  'bot-draft/safety-pack/releases/safety-pack-release.controller.ts#rollback',
  'bot-draft/templates/template-admin.controller.ts#pushSafetyFix',
  'billing/controller/credits-admin.controller.ts#runCutover',
  'chatbot/safety/go-live.controller.ts#runBackfill',
  'chatbot/sharing/staff-assistants.controller.ts#memoryCutover',
  'chatbot/sharing/staff-assistants.controller.ts#push',
  'knowledge-base/controller/kb-book-migration.controller.ts#run',
  'knowledge-base/controller/kb-book-migration.controller.ts#seedNotes',
];

/**
 * Every `UPDATE chatbots` not pinned to one bot, by file, with the confirmed route that reaches
 * it, or why none does (a migration, a nightly job, a per-bot loop already listed).
 */
const BULK_SQL: Record<string, string> = {
  'bot-draft/safety-pack/releases/safety-pack-release.service.ts':
    'bot-draft/safety-pack/releases/safety-pack-release.controller.ts#release',
  'chatbot/privacy/stage5-migration.ts':
    'none: a one-time Stage 5 script, run from the CLI with its own report',
  'llm/router/recipe/embedding-mirrors.ts':
    'none: a changed document is marked stale for the bots reading it (no route)',
};

interface Route {
  key: string;
  verb: string;
  decorators: string;
  params: string;
}

/** The write routes of one controller file, with their decorator block and parameter text. */
const writeRoutes = (path: string, text: string): Route[] => {
  const routes: Route[] = [];
  const re =
    /((?:\s*@[A-Za-z]+\([^@]*?\)\s*)+)\s*(?:async\s+)?([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)\s*(?::[^{]+)?\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [, decorators, name, params] = m;
    const verb = /@(Post|Put|Patch|Delete)\(/.exec(decorators)?.[1];
    if (!verb) continue;
    routes.push({ key: `${rel(path)}#${name}`, verb, decorators, params });
  }
  return routes;
};

/** DTO class names whose fields name many bots or a dry run (following `extends`). */
const bulkShapedDtos = (): Set<string> => {
  const classes = new Map<string, { body: string; parent?: string }>();
  for (const file of FILES) {
    const text = readFileSync(file, 'utf8');
    const re =
      /export class (\w+)(?:\s+extends\s+(\w+))?[^{]*\{([\s\S]*?)\n\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) classes.set(m[1], { body: m[3], parent: m[2] });
  }
  const own = (body: string) =>
    /\bchatbotIds[?!]?\s*:\s*string\[\]/.test(body) ||
    /\ball\?\s*:\s*boolean/.test(body) ||
    /\bdryRun[?!]?\s*:\s*boolean/.test(body);
  const bulk = new Set<string>();
  const isBulk = (name: string, seen = new Set<string>()): boolean => {
    const c = classes.get(name);
    if (!c || seen.has(name)) return false;
    seen.add(name);
    return own(c.body) || (!!c.parent && isBulk(c.parent, seen));
  };
  for (const name of classes.keys()) if (isBulk(name)) bulk.add(name);
  return bulk;
};

const controllers = FILES.filter((f) => f.endsWith('.controller.ts'));
const routes = controllers.flatMap((f) =>
  writeRoutes(f, readFileSync(f, 'utf8')),
);
const confirmed = (r: Route) => /@ConfirmedAction\(/.test(r.decorators);

describe('FX17 A: bulk writes are confirmed', () => {
  it('finds the controllers it reads', () => {
    expect(controllers.length).toBeGreaterThan(50);
    expect(routes.length).toBeGreaterThan(100);
  });

  it('every write route shaped like a bulk write is behind @ConfirmedAction', () => {
    const dtos = bulkShapedDtos();
    const unconfirmed = routes
      .filter((r) => !NOT_BULK_BOT_WRITES[r.key])
      .filter((r) =>
        [...r.params.matchAll(/:\s*(\w+)/g)].some(([, t]) => dtos.has(t)),
      )
      .filter((r) => !confirmed(r))
      .map((r) => r.key);
    expect(unconfirmed).toEqual([]);
  });

  it('every bulk write found by reading the services is confirmed', () => {
    const byKey = new Map(routes.map((r) => [r.key, r]));
    for (const key of KNOWN_BULK_ROUTES) {
      expect({ key, found: byKey.has(key) }).toEqual({ key, found: true });
      expect({ key, confirmed: confirmed(byKey.get(key)!) }).toEqual({
        key,
        confirmed: true,
      });
    }
  });

  it('every UPDATE chatbots that reaches more than one bot is accounted for', () => {
    const unlisted: string[] = [];
    for (const file of FILES) {
      if (file.includes(`${'database'}/migrations`)) continue;
      const text = readFileSync(file, 'utf8');
      const re = /UPDATE\s+chatbots\b([^`]*)`/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const where = /WHERE([\s\S]*)$/i.exec(m[1])?.[1] ?? '';
        const oneBot = /\bid\s*=\s*\$\d+/.test(where);
        if (!oneBot && !BULK_SQL[rel(file)]) unlisted.push(rel(file));
      }
    }
    expect([...new Set(unlisted)]).toEqual([]);
    for (const route of Object.values(BULK_SQL)) {
      if (route.startsWith('none:')) continue;
      expect(KNOWN_BULK_ROUTES).toContain(route);
    }
  });
});
