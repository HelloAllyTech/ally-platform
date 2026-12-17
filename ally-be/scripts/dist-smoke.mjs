#!/usr/bin/env node
/**
 * MESH3-FX A3: smoke-test the code production runs, `node dist/main`, not ts-jest's or `nest start`'s.
 *
 * Every unit and Postgres spec ran green while `node dist/main` answered 500 on every recipe Save:
 * a dynamic `import('src/…')` resolves under ts-jest and ts-node but not in the compiled build
 * (`nest build` rewrites only static `src/` imports). This starts the compiled app against a
 * migrated, seeded database and calls the routes that broke:
 *
 *   1. GET  /api/health                                   → 200
 *   2. POST /api/v1/chatbots                              → a draft bot (the seeded admin)
 *   3. PUT  /api/v1/chatbots/:id/recipe                   → 200 (Save on a draft)
 *   4. POST /api/v1/chatbots/:id/recipe/reread            → 201, a re-read starts and finishes
 *   5. POST /api/v1/admin/model-router/recipe/rehearsal/plan → 201 with counts
 *   6. no response body carries "Cannot find module", a path into dist/, or a stack
 *
 * Needs: `npm run build`, a migrated database (`npm run migration:run`), the seed (`npm run seed`),
 * Redis, and the app's env (CI copies .env.example and overrides the connection settings).
 * Runs with MESH_RECIPE_ENABLED=true for its own process only. Makes no model call: the bot has no
 * documents, so the re-read has nothing to embed, and the plan only counts.
 *
 * Usage: node scripts/dist-smoke.mjs   (SMOKE_PORT, default 8199)
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const port = Number(process.env.SMOKE_PORT || 8199);
const base = `http://localhost:${port}/api`;
const email = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const password = process.env.SEED_DEFAULT_PASSWORD || 'Password123!';
const failures = [];
const LEAKS = [/Cannot find module/i, /\/dist\//, /\n\s+at /, /Require stack/i];

function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  for (const leak of LEAKS) {
    if (leak.test(text))
      check(`${method} ${path} leaks nothing`, false, text.slice(0, 300));
  }
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text };
}

/**
 * The seed's admin may create bots and open the recipe admin: Good Bots and Manage costs on (setup
 * only, through the same table the editor writes). A fresh database has neither.
 */
async function grantGoodBots() {
  const client = new pg.Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO admin_feature_toggles ("userId", "featureKey", enabled)
       SELECT id, key, true FROM users, unnest($2::text[]) AS key WHERE email = $1
       ON CONFLICT ("userId", "featureKey") DO UPDATE SET enabled = true`,
      [email, ['whatsapp_bot', 'manage_costs']],
    );
  } finally {
    await client.end();
  }
}

async function main() {
  await grantGoodBots();
  const app = spawn('node', ['dist/main'], {
    env: { ...process.env, PORT: String(port), MESH_RECIPE_ENABLED: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  app.stdout.on('data', (d) => (log += d));
  app.stderr.on('data', (d) => (log += d));
  let exited = null;
  app.on('exit', (code) => (exited = code));

  try {
    let up = false;
    for (let i = 0; i < 120 && exited === null; i++) {
      const res = await fetch(`${base}/health`).catch(() => null);
      if (res?.status === 200) {
        up = true;
        break;
      }
      await sleep(1000);
    }
    check(
      'node dist/main starts and /api/health answers 200',
      up,
      up ? '' : `exit ${exited}`,
    );
    if (!up) {
      console.log(log.split('\n').slice(-40).join('\n'));
      return;
    }

    const login = await call('POST', '/v1/auth/login', {
      body: { username: email, password },
    });
    const token = login.json?.accessToken;
    check('the seeded admin signs in', Boolean(token), `HTTP ${login.status}`);
    if (!token) return;

    const bot = await call('POST', '/v1/chatbots', {
      token,
      body: { name: 'Dist smoke bot' },
    });
    const id = bot.json?.id;
    check('a draft bot is created', Boolean(id), `HTTP ${bot.status}`);
    if (!id) return;

    const save = await call('PUT', `/v1/chatbots/${id}/recipe`, {
      token,
      body: { recipe: { parts: { knowledge: { steps: 3 } } } },
    });
    check(
      'Save on a draft answers 200',
      save.status === 200,
      `HTTP ${save.status} ${save.text.slice(0, 200)}`,
    );

    const reread = await call('POST', `/v1/chatbots/${id}/recipe/reread`, {
      token,
      body: { model: 'text-embedding-3-large' },
    });
    check(
      'a re-read starts',
      reread.status === 201,
      `HTTP ${reread.status} ${reread.text.slice(0, 200)}`,
    );

    let progress = null;
    for (let i = 0; i < 20; i++) {
      progress = await call('GET', `/v1/chatbots/${id}/recipe`, { token });
      if (progress.status !== 200) break;
      await sleep(250);
    }
    check(
      'the recipe view answers 200 after the re-read',
      progress?.status === 200,
      `HTTP ${progress?.status}`,
    );

    const plan = await call(
      'POST',
      '/v1/admin/model-router/recipe/rehearsal/plan',
      {
        token,
        body: { chatbotIds: [id] },
      },
    );
    check(
      'the rehearsal plan answers with counts',
      plan.status === 201 && typeof plan.json?.bots === 'number',
      `HTTP ${plan.status} ${plan.text.slice(0, 200)}`,
    );

    const missing = await call(
      'PUT',
      `/v1/chatbots/00000000-0000-4000-8000-000000000000/recipe`,
      {
        token,
        body: { recipe: {} },
      },
    );
    check(
      'an error answers with a request id',
      missing.status >= 400 && typeof missing.json?.requestId === 'string',
      `HTTP ${missing.status}`,
    );
  } finally {
    app.kill('SIGTERM');
    await sleep(500);
    if (failures.length) {
      console.log('--- last lines of the app log ---');
      console.log(log.split('\n').slice(-40).join('\n'));
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    failures.push('the smoke script itself');
  })
  .finally(() => {
    if (failures.length) {
      console.error(`\n${failures.length} smoke check(s) failed.`);
      process.exit(1);
    }
    console.log('\nThe compiled app passed every smoke check.');
    process.exit(0);
  });
