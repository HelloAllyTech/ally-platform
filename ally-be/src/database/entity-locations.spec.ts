import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * The app loads entities only from `dist/common/entities/*.entity.js` and
 * `dist/<module>/entity/*.entity.js` (data-source.ts). An `@Entity` anywhere else compiles and
 * passes mocked specs, then fails at runtime with "No metadata for … was found" (TE1 found this
 * when its suites first ran: every template install that saved a rule answered 500).
 */
const SRC = join(__dirname, '..');
const LOADED = /^(common\/entities\/[^/]+|[^/]+\/entity\/[^/]+)\.entity\.ts$/;
/** Known before this check; read through raw SQL or not yet used through a repository. */
const GRANDFATHERED = new Set([
  'chatbot/exact-answers/chatbot-exact-answers.entity.ts',
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'test' || name === 'node_modules' ? [] : files(path);
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('entity locations', () => {
  it('every @Entity lives where the app loads entities from', () => {
    const misplaced = files(SRC)
      .filter((f) => /^@Entity\(/m.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f).split('\\').join('/'))
      .filter((f) => !LOADED.test(f) && !GRANDFATHERED.has(f));
    expect(misplaced).toEqual([]);
  });
});
