import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * FX17 B (M12-1): a bot's safety pack has one home, its own `chatbots` row, and one writer,
 * `bot-pack.ts`. Setup kept the pack on the draft and only publish copied it over, so a new
 * mental-health bot ran at Standard privacy until Go live. This fails when anything else writes
 * the pack on an existing bot: SQL `UPDATE chatbots … safety_pack =`, or a repository update of
 * `Chatbot` with `safetyPack`.
 *
 * Creating a bot with its pack in the same INSERT (copy, import) is allowed: that is the row's
 * first value, not a second home.
 */
const SRC = join(__dirname, '..', '..', '..');

const WRITER = 'bot-draft/safety-pack/bot-pack.ts';

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (['test', 'migrations', 'node_modules', 'eval'].includes(name))
        continue;
      files(path, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) {
      out.push(path);
    }
  }
  return out;
}

// The SET list only (up to WHERE): a WHERE on the pack is a read.
const SQL_WRITE =
  /UPDATE\s+"?chatbots"?\s+SET\b(?:(?!\bWHERE\b)[^`])*?\bsafety_pack\s*=/g;
const REPO_WRITE =
  /(?:getRepository\(Chatbot\)|chatbotRepository|chatbots)\s*\.update\(\s*\{[^}]*\}\s*,\s*\{[^;]*?\bsafetyPack\s*:/g;

describe('a bot’s safety pack has one writer (FX17 B)', () => {
  const writers = files(SRC).flatMap((path) => {
    const text = readFileSync(path, 'utf8');
    const file = relative(SRC, path);
    return [...text.matchAll(SQL_WRITE), ...text.matchAll(REPO_WRITE)].map(
      () => file,
    );
  });

  it('only bot-pack.ts writes chatbots.safety_pack', () => {
    expect([...new Set(writers)]).toEqual([WRITER]);
  });

  it('the scan sees a write when there is one', () => {
    const sample = `await m.query(\`UPDATE chatbots SET settings = $2, safety_pack = $3 WHERE id = $1\`, []);
      await m.getRepository(Chatbot).update({ id }, { name, safetyPack: next.id });`;
    expect([...sample.matchAll(SQL_WRITE)]).toHaveLength(1);
    const read = `UPDATE chatbots SET safety_pack_version = $2 WHERE safety_pack = $1`;
    expect([...read.matchAll(SQL_WRITE)]).toHaveLength(0);
    expect([...sample.matchAll(REPO_WRITE)]).toHaveLength(1);
  });
});
