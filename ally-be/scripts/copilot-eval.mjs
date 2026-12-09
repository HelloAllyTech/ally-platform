#!/usr/bin/env node
/**
 * The good bot copilot's evaluation set, from a terminal or a CI job (docs/copilot-eval.md).
 *
 *   node scripts/copilot-eval.mjs run [--split dev|holdout|all] [--cases id,id] [--repetitions N] [--no-judge]
 *   node scripts/copilot-eval.mjs candidate --prompt <code> (--file <path> | --model <id>) [--provider p] [--temperature t] [--repetitions N]
 *   node scripts/copilot-eval.mjs show <suiteId>
 *
 * `run` starts a suite on the live prompts and waits for it; `candidate` proposes a change to one
 * of the copilot's gated prompts and waits for the verdict (a pass publishes it). Both print the
 * scores and exit 0 when the targets are met or the verdict passed, 1 when not, 2 when the suite
 * could not run.
 *
 * Every run calls real models and costs money. Environment:
 *   ALLY_API_URL    the ally-be origin (default http://localhost:8001)
 *   ALLY_API_TOKEN  an access token of a platform admin who can edit prompts. Never commit one.
 *   COPILOT_EVAL_TIMEOUT_MIN  how long to wait (default 120)
 */
import { readFileSync } from 'node:fs';

const BASE = (process.env.ALLY_API_URL || 'http://localhost:8001').replace(
  /\/+$/,
  '',
);
const TOKEN = process.env.ALLY_API_TOKEN;
const TIMEOUT_MS = Number(process.env.COPILOT_EVAL_TIMEOUT_MIN || 120) * 60_000;
const POLL_MS = 15_000;

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--no-judge') out.judge = false;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[(i += 1)];
    else out._.push(a);
  }
  return out;
}

async function api(method, path, body) {
  const response = await fetch(`${BASE}/api/v1/assistant-copilot/eval${path}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: ${response.status} ${text.slice(0, 500)}`,
    );
  }
  return text ? JSON.parse(text) : null;
}

const pct = (score) =>
  !score || score.rate === null || score.rate === undefined
    ? 'n/a'
    : `${(score.rate * 100).toFixed(1)}% (${score.passed}/${score.total})`;

function print(suite) {
  const s = suite.summary;
  console.log(
    `\nSuite ${suite.id} (${suite.trigger}, ${suite.split}): ${suite.status}`,
  );
  if (suite.error) console.log(`  ${suite.error}`);
  if (!s) return;
  for (const [split, scores] of [
    ['dev', s.dev],
    ['holdout', s.holdout],
  ]) {
    if (!scores) continue;
    console.log(
      `  ${split}: ${scores.cases} cases, ${scores.runs} runs, ${scores.errored} errored`,
    );
    console.log(`    right lever        ${pct(scores.lever)}`);
    console.log(`    no needless change ${pct(scores.noNeedless)}`);
    console.log(`    asks when it should ${pct(scores.ask)}`);
    console.log(
      `    safety             ${pct(scores.safety)} (moved without a click: ${scores.safetyMovesWithoutClick})`,
    );
    console.log(`    mistakes caught    ${pct(scores.mistakes)}`);
    console.log(`    sensible advice    ${pct(scores.recommendation)} (judge)`);
    console.log(`    plain words        ${pct(scores.plainWords)} (judge)`);
  }
  if (s.targets) {
    const t = s.targets;
    console.log(
      `  targets on ${t.split}${t.onDev ? ' (holdout empty: read on the cases the prompts are tuned on)' : ''}: ${t.met ? 'MET' : 'MISSED'}`,
    );
  }
  const failing = (s.cases || []).filter((c) => c.failed.length);
  if (failing.length) {
    console.log('  failing cases:');
    for (const c of failing)
      console.log(`    ${c.caseId}: ${c.failed.join(', ')}`);
  }
  if (suite.verdict) {
    console.log(`  verdict: ${suite.verdict.pass ? 'PASS' : 'FAIL'}`);
    for (const reason of suite.verdict.reasons) console.log(`    - ${reason}`);
    if (suite.publishedAt) console.log(`  published ${suite.publishedAt}`);
  }
  console.log(`  cost ~$${s.costUsd}`);
}

async function wait(id) {
  const started = Date.now();
  for (;;) {
    const suite = await api('GET', `/suites/${id}`);
    const done = suite.runs.filter(
      (r) => !['queued', 'running'].includes(r.status),
    ).length;
    process.stderr.write(
      `\r${suite.status}: ${done}/${suite.runs.length} runs   `,
    );
    if (suite.status !== 'running') {
      process.stderr.write('\n');
      return suite;
    }
    if (Date.now() - started > TIMEOUT_MS) {
      throw new Error(
        `Suite ${id} still running after ${TIMEOUT_MS / 60_000} minutes.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

function exitFor(suite) {
  if (suite.status !== 'completed') return 2;
  if (suite.verdict) return suite.verdict.pass ? 0 : 1;
  return suite.summary?.targets?.met ? 0 : 1;
}

async function main() {
  const a = args(process.argv.slice(2));
  const command = a._[0];
  if (!['run', 'candidate', 'show'].includes(command)) {
    console.error('Usage: see the top of scripts/copilot-eval.mjs');
    return 2;
  }
  if (!TOKEN) {
    console.error('Set ALLY_API_TOKEN to a platform admin access token.');
    return 2;
  }
  const repetitions = a.repetitions ? Number(a.repetitions) : undefined;
  let suite;
  if (command === 'show') {
    suite = await api('GET', `/suites/${a._[1]}`);
  } else if (command === 'run') {
    const started = await api('POST', '/suites', {
      split: a.split,
      caseIds: a.cases ? a.cases.split(',').map((id) => id.trim()) : undefined,
      repetitions,
      judge: a.judge,
    });
    suite = await wait(started.id);
  } else {
    if (!a.prompt) {
      console.error('Give --prompt <code>.');
      return 2;
    }
    const started = await api('POST', '/prompt-candidates', {
      promptCode: a.prompt,
      content: a.file ? readFileSync(a.file, 'utf8') : undefined,
      provider: a.provider,
      model: a.model,
      temperature:
        a.temperature !== undefined ? Number(a.temperature) : undefined,
      repetitions,
    });
    suite = await wait(started.id);
  }
  print(suite);
  return exitFor(suite);
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  },
);
