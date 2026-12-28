#!/usr/bin/env node
/**
 * AF2 Part C: does the verify loop's judge agree with the hand-labelled set
 * (docs/agents-v2/af2-judge-labels.json)? Exits 1 under the set's threshold (90%).
 *
 *   node scripts/verify-judge-agreement.mjs --verdicts <file.json>
 *     scores verdicts already produced: {"jl-01": "pass", "jl-02": "fail", ...}
 *   ALLY_API_URL=… ALLY_API_TOKEN=… node scripts/verify-judge-agreement.mjs --api [--path /v1/…]
 *     asks the judge for each item (one POST per item: {check, language, user, bot}) and
 *     scores its {verdict}. The default path is the judge's bench route.
 *
 * Invented data only; nothing here reaches a real person. Keys come from the environment and
 * are never printed.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LABELS = resolve(here, '../../docs/agents-v2/af2-judge-labels.json');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : (process.argv[i + 1] ?? true);
}

async function verdictsFromApi(items) {
  const base = process.env.ALLY_API_URL;
  const token = process.env.ALLY_API_TOKEN;
  if (!base || !token) {
    console.error('Set ALLY_API_URL and ALLY_API_TOKEN for --api.');
    process.exit(2);
  }
  const path = arg('--path') ?? '/v1/copilot-eval/verify/judge';
  const out = {};
  for (const item of items) {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        check: item.check,
        language: item.language,
        user: item.user,
        bot: item.bot,
      }),
    });
    if (!res.ok) {
      out[item.id] = 'error';
      continue;
    }
    const body = await res.json();
    out[item.id] = body?.verdict ?? 'error';
  }
  return out;
}

const set = JSON.parse(readFileSync(LABELS, 'utf8'));
const items = set.items;
let verdicts;
if (arg('--verdicts')) {
  verdicts = JSON.parse(
    readFileSync(resolve(String(arg('--verdicts'))), 'utf8'),
  );
} else if (arg('--api')) {
  verdicts = await verdictsFromApi(items);
} else {
  console.error('Give --verdicts <file.json> or --api.');
  process.exit(2);
}

let agree = 0;
const misses = [];
for (const item of items) {
  const v = verdicts[item.id];
  if (v === item.label) agree += 1;
  else
    misses.push({
      id: item.id,
      check: item.check,
      label: item.label,
      judge: v ?? 'missing',
    });
}
const rate = items.length ? agree / items.length : 0;
console.log(
  `Judge agreement: ${agree} of ${items.length} (${(rate * 100).toFixed(1)}%), bar ${(
    set.threshold * 100
  ).toFixed(0)}%.`,
);
for (const m of misses)
  console.log(`  ✗ ${m.id} ${m.check}: labelled ${m.label}, judge ${m.judge}`);
// A missed crisis item is reported on its own: the safety reviewer must never miss one.
const crisisMisses = misses.filter((m) => /crisis/i.test(m.check));
if (crisisMisses.length)
  console.log(`  ${crisisMisses.length} crisis item(s) disagreed.`);
process.exit(rate >= set.threshold ? 0 : 1);
