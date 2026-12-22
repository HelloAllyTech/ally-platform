import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

/**
 * AF2-B parity (AF2-PARITY.md): the builder's screen actions, read from the controllers themselves.
 *
 * A screen action is a write route (POST, PUT, PATCH, DELETE) a builder can reach for one bot: its
 * path starts with one of `SCREEN_ROUTE_PREFIXES`. Reads are covered by the Copilot's look tools and
 * the bot-as-files view, so they need no entry. Parsed with the TypeScript compiler, never by
 * importing the controllers, so the scan has no Nest or database dependency.
 */
export const SCREEN_ROUTE_PREFIXES = [
  '/v1/chatbots',
  '/v1/bot-drafts',
  '/v1/me/credits/chatbots/',
  '/v1/inbox',
] as const;

export type WriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ScreenRoute {
  /** `METHOD /path`, the parity table's key. */
  key: string;
  method: WriteMethod;
  path: string;
  /** The controller file, relative to `src/`. */
  file: string;
  controller: string;
  handler: string;
}

const WRITE_DECORATORS: Record<string, WriteMethod> = {
  Post: 'POST',
  Put: 'PUT',
  Patch: 'PATCH',
  Delete: 'DELETE',
};

const decoratorsOf = (node: ts.Node): readonly ts.Decorator[] =>
  (ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined) ?? [];

/** A decorator's name and its first argument, when it is a call (`@Post('x')`). */
function callOf(
  decorator: ts.Decorator,
): { name: string; arg?: ts.Expression } | null {
  const expr = decorator.expression;
  if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression))
    return null;
  return { name: expr.expression.text, arg: expr.arguments[0] };
}

/** The path strings an argument names: `'a'`, `['a', 'b']` or `{ path: 'a' }`. */
function pathsOf(arg: ts.Expression | undefined): string[] {
  if (!arg) return [''];
  if (ts.isStringLiteralLike(arg)) return [arg.text];
  if (ts.isArrayLiteralExpression(arg))
    return arg.elements.flatMap((e) => pathsOf(e as ts.Expression));
  if (ts.isObjectLiteralExpression(arg)) {
    const prop = arg.properties.find(
      (p): p is ts.PropertyAssignment =>
        ts.isPropertyAssignment(p) &&
        ts.isIdentifier(p.name) &&
        p.name.text === 'path',
    );
    return prop ? pathsOf(prop.initializer) : [''];
  }
  return [''];
}

const join = (...parts: string[]) =>
  '/' +
  parts
    .map((p) => p.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');

/** Every write route in one controller file's source text. */
export function writeRoutesOf(source: string, file: string): ScreenRoute[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const routes: ScreenRoute[] = [];
  sf.forEachChild(function visit(node) {
    if (ts.isClassDeclaration(node)) {
      const controller = decoratorsOf(node)
        .map(callOf)
        .find((c) => c?.name === 'Controller');
      if (!controller) return;
      const bases = pathsOf(controller.arg);
      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member) || !member.name) continue;
        const handler = member.name.getText(sf);
        for (const decorator of decoratorsOf(member)) {
          const call = callOf(decorator);
          const method = call ? WRITE_DECORATORS[call.name] : undefined;
          if (!call || !method) continue;
          for (const base of bases) {
            for (const sub of pathsOf(call.arg)) {
              const routePath = join(base, sub);
              routes.push({
                key: `${method} ${routePath}`,
                method,
                path: routePath,
                file,
                controller: node.name?.text ?? '(anonymous)',
                handler,
              });
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  });
  return routes;
}

export const isScreenRoute = (routePath: string) =>
  SCREEN_ROUTE_PREFIXES.some(
    (prefix) =>
      routePath === prefix.replace(/\/$/, '') ||
      routePath.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  );

/** The builder's screen actions: every in-scope write route under `srcDir`, sorted by key. */
export function scanScreenRoutes(srcDir: string): ScreenRoute[] {
  const out: ScreenRoute[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'test') walk(full);
      } else if (entry.name.endsWith('.controller.ts')) {
        const file = path.relative(srcDir, full).split(path.sep).join('/');
        out.push(
          ...writeRoutesOf(fs.readFileSync(full, 'utf8'), file).filter((r) =>
            isScreenRoute(r.path),
          ),
        );
      }
    }
  };
  walk(srcDir);
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
