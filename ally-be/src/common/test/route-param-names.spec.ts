import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * No route may repeat a parameter name across its controller's path and its own
 * (`chatbots/:id/…/message-templates/:id`): Express keeps one value per name, so the second
 * silently replaces the first and the access check reads the wrong id ("Chatbot not found").
 */
const SRC = join(__dirname, '..', '..');

function controllers(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'node_modules' ? [] : controllers(path);
    return name.endsWith('.controller.ts') ? [path] : [];
  });
}

const params = (path: string) =>
  [...path.matchAll(/:([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]);

describe('route parameter names', () => {
  it('no route repeats a parameter name', () => {
    const clashes: string[] = [];
    for (const file of controllers(SRC)) {
      const source = readFileSync(file, 'utf8');
      const base = /@Controller\(\s*'([^']*)'/.exec(source)?.[1] ?? '';
      const routes = source.matchAll(
        /@(Get|Post|Put|Patch|Delete|All)\(\s*'([^']*)'/g,
      );
      for (const [, verb, path] of routes) {
        const names = [...params(base), ...params(path)];
        const repeated = names.filter((n, i) => names.indexOf(n) !== i);
        if (repeated.length)
          clashes.push(
            `${relative(SRC, file)}: ${verb.toUpperCase()} ${base}/${path} repeats :${repeated.join(', :')}`,
          );
      }
    }
    expect(clashes).toEqual([]);
  });
});
