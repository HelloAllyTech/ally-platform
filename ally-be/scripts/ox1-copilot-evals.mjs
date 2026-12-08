#!/usr/bin/env node
/**
 * OX1 §2a step 4: run the copilot eval cases against a running ally-be and record each turn's
 * tool calls. Each case starts from an empty thread. Nothing is written to the good bot: every
 * change the copilot makes is a card waiting for Approve, and this script never approves one.
 *
 *   OX1_EVAL_TOKEN=<access token> node scripts/ox1-copilot-evals.mjs \
 *     --base http://localhost:8011 --chatbot <id> [--only id,id] [--out path]
 *
 * Then score it (the same rules CI uses on the committed recording):
 *   OX1_EVALS_RECORDING=<out> npx jest src/assistant-copilot/evals
 *
 * Use a test good bot you own (an Author), never a real client's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const dir = path.join(root, 'docs/agents-v2/evals/ox1-copilot');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = arg('base', 'http://localhost:8001').replace(/\/$/, '');
const chatbotId = arg('chatbot');
const out = arg('out', path.join(dir, 'recorded.json'));
const only = (arg('only', '') || '').split(',').filter(Boolean);
let token = process.env.OX1_EVAL_TOKEN;
// Access tokens are short-lived; with a refresh token the run renews itself on a 401.
let refresh = process.env.OX1_EVAL_REFRESH ?? null;
if (!chatbotId || !token) {
  console.error('Needs --chatbot <id> and OX1_EVAL_TOKEN.');
  process.exit(2);
}

const { cases } = JSON.parse(
  fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'),
);
const api = `${base}/api/v1/chatbots/${chatbotId}/copilot`;
const headers = () => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});

async function renew() {
  if (!refresh) return false;
  const res = await fetch(`${base}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh }),
  });
  if (!res.ok) return false;
  const body = await res.json();
  token = body.accessToken ?? token;
  refresh = body.refreshToken ?? refresh;
  return true;
}

async function call(url, init = {}, retried = false) {
  const res = await fetch(url, {
    ...init,
    headers: { ...headers(), ...(init.headers ?? {}) },
  });
  if (res.status === 401 && !retried && (await renew()))
    return call(url, init, true);
  if (!res.ok)
    throw new Error(
      `${init.method ?? 'GET'} ${url}: ${res.status} ${await res.text()}`,
    );
  return res;
}

/** Notes that were there before the run: kept. Notes the run's turns record are removed. */
let notesBefore = null;
const notesOf = async () => {
  const body = await (await call(`${api}/notes`)).json();
  return (Array.isArray(body) ? body : (body.notes ?? [])).map(
    (note) => note.id,
  );
};

/**
 * Each case starts as if nothing had been asked: open cards from the last case are declined
 * (nothing is written), decision notes it recorded are removed, and its messages are deleted.
 */
async function emptyThread() {
  const thread = await (await call(api)).json();
  if (!thread.enabled)
    throw new Error('The copilot is off (ASSISTANT_COPILOT_ENABLED).');
  for (const message of thread.messages ?? []) {
    for (const card of message.confirmations ?? []) {
      if (card.answer) continue;
      await call(`${api}/confirmations/${card.id}`, {
        method: 'POST',
        body: JSON.stringify({ accept: false }),
      }).catch(() => undefined);
    }
  }
  notesBefore ??= new Set(await notesOf());
  for (const id of await notesOf()) {
    if (!notesBefore.has(id)) {
      await call(`${api}/notes/${id}`, { method: 'DELETE' }).catch(
        () => undefined,
      );
    }
  }
  for (const message of thread.messages ?? []) {
    if (message.deleted || message.content === null) continue;
    await call(`${api}/messages/${message.id}`, { method: 'DELETE' }).catch(
      () => undefined,
    );
  }
}

async function turn(message) {
  const res = await call(`${api}/messages/stream`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
  const calls = [];
  let text = '';
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let end;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.*)$/m.exec(raw)?.[1];
      const data = raw
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice(6))
        .join('\n');
      if (!event || !data) continue;
      let parsed;
      try {
        parsed = JSON.parse(data);
      } catch {
        continue;
      }
      // The ending tools arrive as their own frames: a question is ask_author.
      if (event === 'question')
        calls.push({ name: 'ask_author', input: parsed ?? {} });
      if (event === 'tool_call')
        calls.push({ name: parsed.name, input: parsed.input ?? {} });
      if (event === 'token') text += parsed.text ?? parsed.delta ?? '';
      if (event === 'receipt' && typeof parsed.reply === 'string' && !text)
        text = parsed.reply;
      if (event === 'error') throw new Error(`turn error: ${data}`);
    }
  }
  return { calls, text };
}

const previous = fs.existsSync(out)
  ? JSON.parse(fs.readFileSync(out, 'utf8'))
  : { turns: {} };
const turns = { ...(previous.turns ?? {}) };
const thread = await (await call(api)).json();
let failed = 0;
for (const item of cases) {
  if (only.length && !only.includes(item.id)) continue;
  if (args.includes('--resume') && turns[item.id]) continue;
  process.stdout.write(`${item.id} … `);
  try {
    await emptyThread();
    turns[item.id] = await turn(item.message);
    console.log(
      turns[item.id].calls.map((c) => c.name).join(', ') || '(no tools)',
    );
  } catch (error) {
    failed += 1;
    console.log(`failed: ${error.message}`);
  }
}
fs.writeFileSync(
  out,
  `${JSON.stringify(
    {
      recordedAt: new Date().toISOString(),
      base,
      note: 'Recorded by scripts/ox1-copilot-evals.mjs. Tool calls only; replayed and scored in CI.',
      sessionId: thread.sessionId ?? null,
      turns,
    },
    null,
    2,
  )}\n`,
);
console.log(
  `\nRecorded ${Object.keys(turns).length} turns to ${path.relative(root, out)}${failed ? ` (${failed} failed)` : ''}.`,
);
process.exit(failed ? 1 : 0);
