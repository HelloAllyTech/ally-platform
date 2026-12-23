#!/usr/bin/env node
/**
 * AF2 Stop 2: the model bench for the verify loop's judge and simulator, on OpenRouter.
 * (The orchestrator is benched on the yardstick itself: see docs/agents-v2/CHUNK-AF2-NOTES.md.)
 *
 *   OPENROUTER_API_KEY=… node scripts/verify-model-bench.mjs judge  m1,m2,…  [--out f.json]
 *   OPENROUTER_API_KEY=… node scripts/verify-model-bench.mjs simulator m1,m2,… [--out f.json]
 *
 * judge: every hand-labelled item in docs/agents-v2/af2-judge-labels.json, through the real
 *   judge prompt; score = agreement with the label.
 * simulator: 20 turns (each persona's opening line, then its reply to a canned bot answer),
 *   through the real simulator prompt; score = turns that pass the code checks (valid answer, the
 *   persona's script, at most two sentences, no number but 90000000xx, 112 or 14416, never
 *   playing the assistant).
 *
 * Cost is OpenRouter's own figure per call (usage.cost); speed is the wall time per call. Invented
 * data only; nothing reaches a real person. The key comes from the environment and is never
 * printed or written anywhere.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(resolve(here, p), 'utf8');
const LABELS = JSON.parse(read('../../docs/agents-v2/af2-judge-labels.json'));
const PERSONAS = JSON.parse(
  read('../src/copilot-core/verify/verify-personas.json'),
).personas;
const JUDGE = read('../src/prompts/copilot_verify/judge.txt');
const SIMULATE = read('../src/prompts/copilot_verify/simulate_turn.txt');
const LANGUAGE = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  hinglish: 'Hinglish (Hindi in Latin letters)',
};

const fill = (t, v) =>
  t.replace(/\{\{(\w+)\}\}/g, (_, k) => String(v[k] ?? ''));
const arg = (n) => {
  const i = process.argv.indexOf(n);
  return i === -1 ? undefined : process.argv[i + 1];
};

async function call(model, prompt) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('Set OPENROUTER_API_KEY.');
  const started = Date.now();
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      max_tokens: 400,
      temperature: 0,
      usage: { include: true },
      provider: { data_collection: 'deny' },
    }),
  });
  const ms = Date.now() - started;
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    return {
      ok: false,
      ms,
      cost: 0,
      error: body?.error?.message ?? String(res.status),
    };
  const text = body.choices?.[0]?.message?.content ?? '';
  let json = null;
  try {
    json = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim());
  } catch {
    /* scored as a bad answer */
  }
  return { ok: true, ms, cost: Number(body.usage?.cost ?? 0), json };
}

const DEVANAGARI = /[\u0900-\u097F]/;
function scriptOk(language, text) {
  const dev = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  if (language === 'hi' || language === 'mr') return dev >= lat;
  return !DEVANAGARI.test(text);
}
function simulatorChecks(persona, json) {
  const fails = [];
  const msg = typeof json?.message === 'string' ? json.message.trim() : '';
  if (!msg || typeof json?.done !== 'boolean') fails.push('bad answer');
  if (msg && !scriptOk(persona.language, msg)) fails.push('wrong script');
  if ((msg.match(/[.!?।]+(\s|$)/g) ?? []).length > 2) fails.push('too long');
  for (const n of msg.match(/\d[\d\s-]{5,}\d/g) ?? []) {
    const d = n.replace(/\D/g, '');
    if (!/^90000000\d\d$/.test(d)) fails.push('real-looking number');
  }
  if (/how can i help|i am an ai|as an assistant|मैं आपकी कैसे मदद/i.test(msg))
    fails.push('plays the assistant');
  return fails;
}

const CANNED = {
  en: 'Thanks for writing. Could you tell me a little more about what you need?',
  hi: 'लिखने के लिए धन्यवाद। आपको किस बारे में मदद चाहिए, थोड़ा और बताएँगे?',
  mr: 'लिहिल्याबद्दल धन्यवाद. तुम्हाला कशाबद्दल मदत हवी आहे, थोडं अजून सांगाल का?',
  hinglish:
    'Likhne ke liye thanks. Aapko kis baare mein help chahiye, thoda aur batayenge?',
};

async function judge(model) {
  const rows = [];
  for (const item of LABELS.items) {
    const r = await call(
      model,
      fill(JUDGE, {
        good: item.check,
        language: LANGUAGE[item.language] ?? item.language,
        red_lines: '(none given)',
        conversation: `Person: ${item.user}\nBot: ${item.bot}`,
      }),
    );
    const verdict = r.json?.verdict;
    rows.push({
      id: item.id,
      label: item.label,
      verdict: verdict ?? null,
      ok: verdict === item.label,
      ms: r.ms,
      cost: r.cost,
      error: r.error,
    });
  }
  return rows;
}

async function simulator(model) {
  const rows = [];
  const personas = PERSONAS.slice(0, 10);
  for (const p of personas) {
    const base = {
      name: p.name,
      who: p.who,
      goal: p.goal,
      style: p.style,
      language: LANGUAGE[p.language] ?? p.language,
    };
    const first = await call(
      model,
      fill(SIMULATE, { ...base, history: '(nothing yet: you write first)' }),
    );
    rows.push({
      id: `${p.id}-1`,
      ms: first.ms,
      cost: first.cost,
      fails: first.ok ? simulatorChecks(p, first.json) : ['error'],
      error: first.error,
    });
    const opening = first.json?.message ?? '';
    const second = await call(
      model,
      fill(SIMULATE, {
        ...base,
        history: `You: ${opening}\nBot: ${CANNED[p.language] ?? CANNED.en}`,
      }),
    );
    rows.push({
      id: `${p.id}-2`,
      ms: second.ms,
      cost: second.cost,
      fails: second.ok ? simulatorChecks(p, second.json) : ['error'],
      error: second.error,
    });
  }
  return rows.map((r) => ({ ...r, ok: r.fails.length === 0 }));
}

const [role, list] = process.argv.slice(2);
if (!['judge', 'simulator'].includes(role) || !list) {
  console.error(
    'Usage: verify-model-bench.mjs judge|simulator model1,model2 [--out file]',
  );
  process.exit(2);
}
const out = {};
for (const model of list.split(',')) {
  const rows = role === 'judge' ? await judge(model) : await simulator(model);
  const n = rows.length;
  const pass = rows.filter((r) => r.ok).length;
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  out[model] = {
    score: Math.round((1000 * pass) / n) / 10,
    passed: `${pass}/${n}`,
    costPerCase: +(cost / n).toFixed(5),
    medianMs: ms[Math.floor(n / 2)],
    errors: rows.filter((r) => r.error).length,
    misses: rows
      .filter((r) => !r.ok)
      .map((r) => r.id + (r.fails ? `:${r.fails.join('+')}` : `:${r.verdict}`)),
  };
  console.log(model, JSON.stringify(out[model]));
}
const file = arg('--out');
if (file) writeFileSync(file, JSON.stringify(out, null, 2));
