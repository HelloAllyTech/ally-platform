import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { routerJob } from '../router-table.constants';

/**
 * MESH1 guard: every Good Bots model call goes through the router
 * (`LlmCompletionService` or `ModelRouterService`). A Good Bots module that builds
 * an SDK client or an adapter itself, or names a job the router table does not
 * know, would bypass the privacy level, the call log and the switches unseen.
 */
const SRC = join(__dirname, '../../..');
const GOOD_BOTS = [
  'chatbot',
  'whatsapp',
  'assistant-copilot',
  'bot-draft',
  'knowledge-base',
];
/** Files allowed to build an adapter directly, and why. */
const ALLOWED_ADAPTER = new Set([
  // Uses ModelRouterService when present; the factory only where it is absent
  // (hand-built in eval sandboxes and specs).
  'assistant-copilot/service/assistant-copilot-orchestrator.service.ts',
  // The copilot eval sandbox: a test bench, not a live bot.
  'assistant-copilot/eval/sandbox/copilot-eval-sandbox.factory.ts',
]);

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === 'test' || name === '__tests__' ? [] : files(path);
    }
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') ? [path] : [];
  });

const goodBotsFiles = () =>
  GOOD_BOTS.flatMap((dir) => files(join(SRC, dir))).map((path) => ({
    path: relative(SRC, path),
    text: readFileSync(path, 'utf8'),
  }));

describe('MESH1 router guard', () => {
  it('Good Bots modules build no SDK client', () => {
    const offenders = goodBotsFiles()
      .filter(({ text }) =>
        /new (OpenAI|Anthropic|GoogleGenAI|GoogleGenerativeAI)\(/.test(text),
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it('Good Bots modules build no adapter outside the router', () => {
    const offenders = goodBotsFiles()
      .filter(({ text }) => /AgentLlmProviderFactory/.test(text))
      .map(({ path }) => path)
      .filter((path) => !ALLOWED_ADAPTER.has(path));
    expect(offenders).toEqual([]);
  });

  it('every job a Good Bots module names is in the router table', () => {
    const missing = goodBotsFiles().flatMap(({ path, text }) =>
      [...text.matchAll(/taskId: '([a-z0-9-]+)'/g)]
        .map((match) => match[1])
        .filter((id) => !routerJob(id))
        .map((id) => `${path}: ${id}`),
    );
    expect(missing).toEqual([]);
  });
});
