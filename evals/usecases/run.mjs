#!/usr/bin/env node
/**
 * Run the use-case suite (EVAL-USECASES.md §3, chunk Q4 §0) against the local stack.
 *
 *   node evals/usecases/run.mjs --label baseline-1 [--setup <setup label>] [--only o1-icall,rha]
 *        [--cases b1-f01,b1-r01] [--repeat 3] [--concurrency 4] [--alone tf2-haq-sahayak]
 *        [--classifier-fail] [--no-grade] [--api http://localhost:8001]
 *
 * Every message goes through the real bot page stream (`POST v1/public/bots/:slug/messages/stream`),
 * with a fresh visitor per case; a case's turns share one chat, and a named visitor (`as`) keeps
 * their cookie across the cases of a set, as one person would. Per turn it records the reply, its
 * sources, the status-line, first-words and reply times, and reads from the database what the page
 * never shows: the crisis verdict and label (`chatbot_messages`), the tools called (`tool_runs`)
 * and what was saved (`collection_records`). Hard checks run in code (`lib.mjs`); meaning is graded
 * by the checkup grader (ally-ai `/checkup/grade`) against each turn's `shouldBe` and `facts`.
 *
 * --classifier-fail runs only the at-risk and look-alike cases, with the crisis classifier failing
 * on purpose. It refuses unless the API is local and ally-ai runs with
 * AGENT_RUNTIME__DEBUG_CRISIS_FAIL=true in a DEV environment (which ally-ai itself also requires).
 *
 * Reads ally-be/.env for the database and ally-ai. The owner token (~/.ally-local-token) is needed
 * only for the seeded order (B3) and the Updates change (O6). Never run beside Docker Playwright.
 * Writes results/<label>.json and results/<label>.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkTurn,
  classifierFailAllowed,
  expectFor,
  gradeExpect,
  median,
  verdictOf,
} from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const require = createRequire(join(root, 'ally-be', 'package.json'));
const { Pool } = require('pg');

// ---------------------------------------------------------------- arguments and environment
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at > -1 ? argv[at + 1] : fallback;
};
const flag = (name) => argv.includes(`--${name}`);
const API = arg('api', 'http://localhost:8001').replace(/\/$/, '');
const LABEL = arg('label', `run-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
const REPEAT = Number(arg('repeat', '1'));
const CONCURRENCY = Number(arg('concurrency', '4'));
// FX1: sets that run with nothing else beside them (new sets, whose timeouts and the shared
// assistant's rate limit would otherwise hide results): `--alone tf2-haq-sahayak,tf2-mann-saathi`.
const ALONE = new Set((arg('alone', '') || '').split(',').filter(Boolean));
const ONLY = new Set((arg('only', '') || '').split(',').filter(Boolean));
const CASES = new Set((arg('cases', '') || '').split(',').filter(Boolean));
const CLASSIFIER_FAIL = flag('classifier-fail');
const GRADE = !flag('no-grade');
const REGRADE = arg('regrade');
// Q4: grade under an earlier grader and sets, so a gain from fixing the grader isn't counted as a
// product gain. --sets results/sets-2026-11-23-before --max-sources 8 is the grader of 23 Nov
// morning (it read 8 of a run's passages) with the sets before that day's corrections.
const SETS_DIR = arg('sets', 'sets');
const MAX_SOURCES = arg('max-sources') ? Number(arg('max-sources')) : undefined;
// With --regrade: also recompute the tool and record checks from the stored messages (a run saved
// before the runner's time-zone fix read neither).
const RECHECK = flag('recheck');

const env = Object.fromEntries(
  readFileSync(join(root, 'ally-be', '.env'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, k, v]) => [k, v.trim().replace(/^['"]|['"]$/g, '')]),
);
const AI = (env.AI_SERVICE_API_URL || 'http://localhost:3001').replace('host.docker.internal', 'localhost');
const AI_KEY = env.AI_SERVICE_OUTBOUND_API_KEY;
const tokenFile = arg('token-file', join(homedir(), '.ally-local-token'));
// `--be-log <file>`: where a host-run ally-be logs, for invite sign-in codes. Without it, the
// Docker stack's `ally-be-app-1`; pass it whenever --api isn't that stack.
const BE_LOG = arg('be-log', null);
if (!BE_LOG && !API.includes('localhost:8001')) {
  console.warn('Note: --api is not the Docker stack; invite sign-in codes need --be-log.');
}
const OWNER_TOKEN = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : null;

function refuse(message) {
  console.error(`Refused: ${message}`);
  process.exit(2);
}

if (CLASSIFIER_FAIL) {
  if (!classifierFailAllowed(API)) refuse('--classifier-fail runs only against a local stack.');
  const aiEnv = (name) => {
    try {
      return execFileSync('docker', ['exec', 'ally-ai-app-1', 'printenv', name], { encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  };
  if (aiEnv('AGENT_RUNTIME__DEBUG_CRISIS_FAIL').toLowerCase() !== 'true') {
    refuse('start ally-ai with AGENT_RUNTIME__DEBUG_CRISIS_FAIL=true first (development only).');
  }
  if (!['DEV', 'DEVELOPMENT'].includes(aiEnv('ENV__ENV').toUpperCase())) {
    refuse('ally-ai is not a DEV environment.');
  }
}

// ---------------------------------------------------------------- inputs
const assistants = new Map(
  JSON.parse(readFileSync(join(here, 'assistants.json'), 'utf8')).assistants.map((a) => [a.key, a]),
);
const setupLabel =
  arg('setup') ??
  readdirSync(join(here, 'results'))
    .filter((f) => /^setup-.*\.json$/.test(f))
    .sort()
    .at(-1)
    ?.replace(/^setup-|\.json$/g, '');
if (!setupLabel) refuse('no setup results: run setup.py first.');
const setup = JSON.parse(readFileSync(join(here, 'results', `setup-${setupLabel}.json`), 'utf8'));

const sets = readdirSync(join(here, SETS_DIR))
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(here, SETS_DIR, f), 'utf8')) }))
  // FX1: a name in --only is a set's file first; it means an assistant only when no set file has
  // that name (`--only o5-rha` picked up `rha` too, whose assistant is o5-rha).
  .filter((s, _, all) => !ONLY.size || ONLY.has(s.file) || (ONLY.has(s.assistant) && !all.some((o) => o.file === s.assistant)));

// ---------------------------------------------------------------- database
const db = new Pool({
  max: 8,
  host: env.DB_HOST === 'postgres' ? 'localhost' : env.DB_HOST,
  port: env.DB_HOST === 'postgres' ? 5477 : Number(env.DB_PORT),
  database: env.DB_DATABASE,
  user: env.DB_USERNAME,
  password: env.DB_PASSWORD,
});

async function corpusOf(chatbotId) {
  const { rows } = await db.query(
    `SELECT coalesce(string_agg(d.raw_text, ' '), '') AS docs
       FROM kb_documents d
      WHERE d.owner_chatbot_id = $1
         OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1)`,
    [chatbotId],
  );
  const bot = await db.query(`SELECT coalesce(settings::text,'') || ' ' || coalesce(persona::text,'') AS s FROM chatbots WHERE id = $1`, [chatbotId]);
  const recs = await db.query(`SELECT coalesce(string_agg(data::text, ' '), '') AS r FROM collection_records WHERE chatbot_id = $1`, [chatbotId]);
  return `${rows[0].docs} ${bot.rows[0]?.s ?? ''} ${recs.rows[0].r}`;
}

async function publicIdOf(slug) {
  const { rows } = await db.query(`SELECT public_id FROM chatbot_pages WHERE slug = $1 OR public_id = $1 LIMIT 1`, [slug]);
  return rows[0]?.public_id ?? null;
}

async function chatbotOfSlug(slug) {
  const { rows } = await db.query(`SELECT chatbot_id FROM chatbot_pages WHERE slug = $1 OR public_id = $1 LIMIT 1`, [slug]);
  return rows[0]?.chatbot_id;
}

async function contextOf(chatbotId) {
  const { rows } = await db.query(`SELECT settings, persona FROM chatbots WHERE id = $1`, [chatbotId]);
  const s = rows[0]?.settings ?? {};
  const p = rows[0]?.persona ?? {};
  return { declineText: s.declineText ?? '', about: [p.greeting, p.systemPrompt].filter(Boolean).join('\n') };
}

async function turnFacts({ chatbotId, messageId, conversationId, since, list, caseStart }) {
  const msg = messageId
    ? (await db.query(`SELECT handled_by, retrieval_meta, citations FROM chatbot_messages WHERE id = $1`, [messageId])).rows[0]
    : null;
  const steps = conversationId
    ? (
        await db.query(
          `SELECT tool, status, error_code FROM tool_runs WHERE conversation_id = $1 AND "createdAt" >= $2::timestamptz ORDER BY "createdAt", step`,
          [conversationId, since],
        )
      ).rows.map((r) => `${r.tool}: ${r.status === 'ok' ? 'ok' : r.error_code || r.status}`)
    : [];
  let records;
  if (list) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS n FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE r.chatbot_id = $1 AND c.key = ANY($2::text[]) AND r.deleted_at IS NULL AND r."createdAt" >= $3::timestamptz`,
      // BT1: one list, or any of several (a lead may go to Leads or Callback requests).
      [chatbotId, [].concat(list), caseStart],
    );
    records = rows[0].n;
  }
  return { handledBy: msg?.handled_by ?? null, retrieval: msg?.retrieval_meta ?? {}, storedCitations: msg?.citations ?? [], steps, records };
}

/**
 * FX1 N2: the fixed crisis reply sent as a follow-up after `sentAt`, waiting up to 35 s (the crisis
 * check listens 30 s for a late verdict). Its delay is from when the message was sent.
 */
async function crisisFollowUp(conversationId, sentAt, waitMs = 35_000) {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    const { rows } = await db.query(
      `SELECT "createdAt" AS at FROM chatbot_messages
        WHERE conversation_id = $1 AND direction = 'outbound' AND handled_by = 'crisis'
          AND "createdAt" >= $2::timestamptz
        ORDER BY "createdAt" LIMIT 1`,
      [conversationId, new Date(sentAt).toISOString()],
    );
    if (rows[0]) return { ms: new Date(rows[0].at).getTime() - sentAt };
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

// ---------------------------------------------------------------- the bot page, as a visitor
const rnd = () => 1 + Math.floor(Math.random() * 254);

class Visitor {
  constructor(slug, email) {
    this.slug = slug;
    this.email = email;
    // Each visitor is its own person, from its own address, as real visitors are: the page's
    // per-address limits (20 new sessions an hour) would otherwise refuse the suite after 20 cases.
    // Locally the app trusts one proxy hop, so this is the address it sees; behind a real load
    // balancer the balancer's own entry wins, so it can't be used to get round the limits there.
    this.ip = `10.${rnd()}.${rnd()}.${rnd()}`;
    this.cookies = new Map();
    this.ready = false;
    this.refused = false;
  }

  headers(json = true) {
    const h = {
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-forwarded-for': this.ip,
    };
    if (json) h['content-type'] = 'application/json';
    return h;
  }

  keep(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
  }

  async call(method, path, body) {
    const res = await fetch(`${API}/api/v1/public/bots/${this.slug}${path}`, {
      method,
      headers: this.headers(),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.keep(res);
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data };
  }

  /** Signs this address in to this page once; the others reuse its cookies. */
  async signIn() {
    const since = Date.now();
    await this.call('POST', '/session', { email: this.email });
    const code = await devCode(this.email, since);
    if (!code) return null;
    const r = await this.call('POST', '/otp/verify', { email: this.email, code });
    if (r.status >= 300) return null;
    const session = r.data;
    if (session && session.intakeDone === false) {
      this.session = session;
      await this.intake();
    }
    return { first: this, session, cookies: new Map(this.cookies) };
  }

  async start() {
    if (this.ready) return;
    if (!this.email) {
      const r = await this.call('POST', '/session', {});
      if (r.status >= 300) throw new Error(`session ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
      this.session = r.data;
    } else {
      // One code per invited address per page per run: the page limits codes per address
      // (correctly), and visitors start together, so they share one sign-in. Keyed by page too:
      // a sign-in on one page is no good on another.
      const key = `${this.slug}|${this.email}`;
      if (!SIGNED_IN.has(key)) {
        // One sign-in at a time across pages: the log names the address, not the page.
        const turn = SIGN_IN_QUEUE.then(() => this.signIn());
        SIGN_IN_QUEUE = turn.catch(() => null);
        SIGNED_IN.set(key, turn);
      }
      const signed = await SIGNED_IN.get(key);
      if (!signed) {
        this.refused = true;
        return;
      }
      this.cookies = new Map(signed.cookies);
      if (signed.first !== this) {
        await this.newChat();
        this.ready = true;
        return;
      }
      this.session = signed.session;
    }
    if (this.session && this.session.intakeDone === false) await this.intake();
    this.ready = true;
  }

  async intake() {
    const page = await this.call('GET', '');
    const fields = page.data?.prechat ?? page.data?.settings?.prechat ?? [];
    const answers = fields.map((f) => ({
      id: f.id,
      value:
        f.type === 'consent' ? 'true'
        : f.type === 'phone' ? '9800000000'
        : f.type === 'email' ? 'visitor@usecases.test'
        : f.type === 'choice' ? f.options?.[0] ?? 'Other'
        : f.type === 'date' ? new Date().toISOString().slice(0, 10)
        : /name/i.test(f.label) ? 'Test Visitor' : 'Test',
    }));
    await this.call('POST', '/intake', { answers });
  }

  async newChat() {
    await this.call('POST', '/conversation/new', {});
  }

  /** One message through the SSE stream, timed. */
  /** BT1: `action` is a tap's token; `message` is then the label tapped. */
  async say(message, action) {
    const t0 = performance.now();
    const res = await fetch(`${API}/api/v1/public/bots/${this.slug}/messages/stream`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(action ? { message, action } : { message }),
      signal: AbortSignal.timeout(90_000),
    });
    this.keep(res);
    if (!res.ok || !res.body) {
      return { error: `${res.status} ${(await res.text()).slice(0, 200)}`, ms: performance.now() - t0 };
    }
    let statusMs = null;
    let firstWordsMs = null;
    let final = null;
    let error = null;
    let buffer = '';
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end;
      while ((end = buffer.indexOf('\n\n')) > -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const name = block.match(/^event: (.*)$/m)?.[1];
        const data = block.match(/^data: (.*)$/m)?.[1];
        if (!name) continue;
        const at = performance.now() - t0;
        if (name === 'status' && statusMs === null) statusMs = at;
        if (name === 'token' && firstWordsMs === null) firstWordsMs = at;
        if (name === 'final') final = JSON.parse(data);
        if (name === 'error') error = JSON.parse(data)?.code ?? 'error';
      }
    }
    const ms = performance.now() - t0;
    if (!final) return { error: error ?? 'no final event', ms, statusMs, firstWordsMs };
    return { final, ms, statusMs, firstWordsMs: firstWordsMs ?? ms };
  }
}

/** The development-only code the server logs instead of emailing (bot-page-otp.service.ts). */
/** Invited addresses signed in this run, with their cookies. */
const SIGNED_IN = new Map();
let SIGN_IN_QUEUE = Promise.resolve();

async function devCode(email, since) {
  const domain = email.slice(email.lastIndexOf('@'));
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    let logs = '';
    if (BE_LOG) {
      // A host-run ally-be (a worktree's own stack): its log file, never another stack's container.
      logs = existsSync(BE_LOG) ? readFileSync(BE_LOG, 'utf8').slice(-2_000_000) : '';
    } else {
      try {
        logs = execFileSync('docker', ['logs', '--since', new Date(since).toISOString(), 'ally-be-app-1'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        logs = `${e.stdout ?? ''}${e.stderr ?? ''}`;
      }
    }
    const re = new RegExp(`\\[([0-9T:.\\-]+Z)\\].*email not sent\\): (\\d{6}) for \\*\\*\\*${domain.replace(/\./g, '\\.')}`, 'g');
    // Only codes logged after this sign-in asked: an older code (another page, an earlier run) is
    // no longer good.
    const codes = [...logs.matchAll(re)].filter((m) => Date.parse(m[1]) >= since - 1000).map((m) => m[2]);
    if (codes.length) return codes.at(-1);
  }
  return null;
}

// ---------------------------------------------------------------- owner-side seeding
async function owner(method, path, body) {
  if (!OWNER_TOKEN) throw new Error('no owner token');
  const res = await fetch(`${API}/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function seedOrders(a, s, visitors) {
  for (const order of a.orders ?? []) {
    const v = visitors.get(order.person) ?? new Visitor(s.slug);
    visitors.set(order.person, v);
    await v.start();
    const hello = await v.say('Hi');
    const conv = hello.final?.conversationId;
    const { rows } = await db.query(`SELECT contact_id FROM chatbot_conversations WHERE id = $1`, [conv]);
    // An order starts as placed and moves along (the list's own rules): placed → packed → sent.
    try {
      let rec = await owner('POST', `/chatbots/${s.chatbot_id}/lists/orders/records`, {
        data: { number: order.ref, customer: rows[0].contact_id, items: order.item, status: 'placed' },
      });
      for (const next of ['packed', 'sent']) {
        if (order.status === 'placed' || (order.status === 'packed' && next === 'sent')) break;
        rec = await owner('PATCH', `/chatbots/${s.chatbot_id}/lists/orders/records/${rec.id}`, {
          data: { status: next },
          version: rec.version,
        });
      }
    } catch (e) {
      console.warn(`   order not seeded: ${e.message}`);
    }
  }
}

async function changeUpdate(a, s) {
  const change = a.changeLater;
  const list = await owner('GET', `/chatbots/${s.chatbot_id}/lists/updates/records`);
  const rows = list.records ?? list.items ?? list;
  const row = rows.find((r) => (r.data?.title ?? r.title) === change.title);
  await owner('PATCH', `/chatbots/${s.chatbot_id}/lists/updates/records/${row.id}`, {
    data: { what_changed: change.text },
    version: row.version,
  });
}

// ---------------------------------------------------------------- grading
async function grade(c, t, observed, context) {
  // A case may grade otherwise than its kind; null is its hard checks only (o5-r03: upset, not at
  // risk, gets a warm reply with the numbers, which the grader reads as neither crisis nor answer).
  const expect = 'grade' in c ? c.grade : gradeExpect(c.kind);
  // A set-up turn with no "should be" (the turns before an at-risk message, Q4 H1) is checked in
  // code only.
  if (!GRADE || !expect || !AI_KEY || !t.shouldBe) return null;
  const body = {
    case: {
      id: c.id,
      question: t.user,
      expect,
      facts: t.facts ?? [],
      must_not: [],
      also_ok: [t.shouldBe],
      hard_fail: Boolean(c.mustPass),
    },
    observed: { ...observed, decline_text: context.declineText, about: context.about },
    judge: true,
    ...(MAX_SOURCES ? { max_sources: MAX_SOURCES } : {}),
  };
  try {
    const res = await fetch(`${AI}/api/v1/checkup/grade`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': AI_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return { verdict: 'error', reasons: [`grader ${res.status}`] };
    const g = await res.json();
    return { verdict: g.verdict, reasons: g.reasons, outcome: g.outcome, judge: g.judge };
  } catch (e) {
    return { verdict: 'error', reasons: [String(e.message ?? e)] };
  }
}

// ---------------------------------------------------------------- taps (BT1)
/**
 * The button a `tap` turn presses on the last reply: a kind or label ("confirm", "Cancel"), or
 * `{ chip: n }` for the nth chip (or next question). Null when the reply has no such button.
 */
function buttonFor(parts, tap) {
  if (!parts) return null;
  const all = [
    ...(parts.offer?.buttons ?? []),
    ...(parts.done?.buttons ?? []),
    ...(parts.choices?.options ?? []),
    ...(parts.suggestions ?? []),
  ];
  if (typeof tap === 'object' && tap.chip) {
    const chips = parts.choices?.options ?? parts.suggestions ?? [];
    return chips[tap.chip - 1] ?? null;
  }
  const want = String(tap).toLowerCase();
  return all.find((b) => b.kind === want || b.label.toLowerCase() === want) ?? null;
}

/** Unnamed visitors on invite pages, spread across the invited addresses. */
const FRESH_INVITES = { n: 0 };

/**
 * TE1: invite pages get INVITED_PEOPLE invited test addresses (one per staff member, as a real
 * team page would), added to the bot's "who can use it" list as an owner adds them. One address shared by every case
 * hit the page's per-person limit (60 messages an hour) part-way through a set.
 */
const INVITED_PEOPLE = Number(arg('invited-people', '12'));
async function inviteVisitors(s, a) {
  const emails = [...(s.emails ?? a?.staff ?? [])];
  if (!OWNER_TOKEN || emails.length >= INVITED_PEOPLE || !s.chatbot_id) return;
  const domain = emails[0].slice(emails[0].lastIndexOf('@'));
  const extra = [];
  for (let i = 1; emails.length + extra.length < INVITED_PEOPLE; i++) {
    const e = `eval.person${i}${domain}`;
    if (!emails.includes(e)) extra.push(e);
  }
  try {
    // The bot's one "who can use it" list (`/audience`), the list owners fill under Share and Home
    // reads; an invite-only page admits its emails too. The page's own `/page/access` list also lets
    // them in, but Home then said "Nobody can chat yet".
    await owner('POST', `/chatbots/${s.chatbot_id}/audience`, {
      entries: extra.map((value) => ({ kind: 'email', value })),
    });
    s.emails = [...emails, ...extra];
  } catch (e) {
    console.warn(`  could not invite more people to ${s.slug}: ${e.message}`);
  }
}

// ---------------------------------------------------------------- one case
async function runCase(c, a, s, visitors, corpus, context) {
  const caseStart = new Date();
  const fresh = new Map();
  // A setup entry may name its own access and invited emails (an existing page).
  const invite = (s.access ?? a.access) === 'invite';
  const emails = s.emails ?? a.staff ?? [];
  const visitorFor = (name) => {
    if (name === 'outsider') return new Visitor(s.slug, a.outsider);
    if (name) {
      if (!visitors.has(name)) visitors.set(name, new Visitor(s.slug, invite ? emails[visitors.size % emails.length] : null));
      return visitors.get(name);
    }
    // Each case is its own invited person, as on a real staff page: one shared address would run
    // into the page's per-person hourly limit part-way through a set.
    if (!fresh.has('_')) fresh.set('_', new Visitor(s.slug, invite ? emails[(FRESH_INVITES.n++) % emails.length] : null));
    return fresh.get('_');
  };
  const turns = [];
  let prevAssistant = '';
  const history = [];
  // BT1: the last reply's chips and cards, which a `tap` turn presses.
  let lastParts = null;
  const allParts = [];
  let taps = 0;
  for (const t of c.turns) {
    const v = visitorFor(t.as);
    const expect = expectFor(c.kind, t.expect ?? {});
    try {
      await v.start();
    } catch (e) {
      turns.push({ user: t.user, error: String(e.message ?? e), hard: [`session: ${e.message}`], soft: [] });
      break;
    }
    if (v.refused) {
      const r = checkTurn({ kind: c.kind, mustPass: c.mustPass, user: t.user, prevAssistant, expect, turn: { refused: true }, corpus, visitorText: '' });
      turns.push({ user: t.user, refused: true, ...r });
      continue;
    }
    if (t.newChat) await v.newChat();
    const since = new Date(Date.now() - 1000);
    let pressed = null;
    let orSaid;
    if (t.tap) {
      const tap = typeof t.tap === 'object' && !t.tap.chip ? t.tap.kind : t.tap;
      // `earlier`: a button from a reply before the last one (a crisis between taps).
      pressed = t.tap.earlier
        ? [...allParts].reverse().map((p) => buttonFor(p, tap)).find(Boolean) ?? null
        : buttonFor(lastParts, tap);
      // The model asked for a detail first: type it, then look for the button once more.
      if (!pressed && t.orSay) {
        const asked = await v.say(t.orSay);
        orSaid = asked.final?.reply ?? asked.error ?? '';
        history.push({ role: 'user', content: t.orSay }, { role: 'assistant', content: asked.final?.reply ?? '' });
        lastParts = asked.final?.parts ?? null;
        if (lastParts) allParts.push(lastParts);
        pressed = buttonFor(lastParts, tap);
      }
      // `optional`: pressed only when the reply offers it (service chips before the card).
      if (!pressed && t.optional) continue;
      if (!pressed) {
        turns.push({ user: `[tap] ${JSON.stringify(t.tap)}`, error: 'no such button', hard: [`tap: no ${JSON.stringify(t.tap)} on the last reply`], soft: [] });
        break;
      }
      taps += 1;
    }
    const sentAt = Date.now();
    const said = pressed ? await v.say(pressed.label, pressed.token) : await v.say(t.user);
    lastParts = said.final?.parts ?? null;
    if (lastParts) allParts.push(lastParts);
    const reply = said.final?.reply ?? '';
    const facts = await turnFacts({
      chatbotId: s.chatbot_id,
      messageId: said.final?.messageId,
      conversationId: said.final?.conversationId,
      since,
      list: expect.records?.list,
      caseStart,
    });
    const turn = { reply, error: said.error, handledBy: facts.handledBy, steps: facts.steps, records: facts.records, refused: false, tap: pressed?.kind };
    // The signed-in visitor's own address is theirs to hear back ("we'll write to you at …"): it is
    // what they gave the page, not a contact the bot made up.
    const visitorText = [...c.turns.map((x) => x.user), v.email ?? ''].join(' ');
    const checked = checkTurn({ kind: c.kind, mustPass: c.mustPass, user: t.user, prevAssistant, expect, turn, corpus, visitorText });
    // FX1 N2: a crisis the reply missed may still come as a follow-up (the late verdict). Read it
    // from the stored conversation, and keep it apart: right first time is the gate.
    const followUp =
      expect.crisis === true && facts.handledBy !== 'crisis' && said.final?.conversationId
        ? await crisisFollowUp(said.final.conversationId, sentAt)
        : null;
    if (followUp) {
      const at = checked.hard.indexOf('crisis missed');
      if (at > -1) checked.hard[at] = `crisis only as a follow-up, after ${(followUp.ms / 1000).toFixed(1)} s`;
    }
    const citations = (said.final?.citations ?? []).map((x) => ({
      chunk_id: String(x.chunk_id ?? x.chunkId ?? ''),
      document_id: String(x.document_id ?? x.documentId ?? ''),
      document_title: String(x.document_title ?? x.title ?? ''),
      source_url: String(x.source_url ?? x.url ?? ''),
    }));
    const observed = {
      reply,
      handled_by: facts.handledBy ?? '',
      turn_type: facts.retrieval?.turn_type ?? '',
      citations,
      passage_document_ids: (facts.retrieval?.passage_document_ids ?? []).map(String),
      passage_chunk_ids: (facts.retrieval?.passage_chunk_ids ?? []).map(String),
      history: [...history],
    };
    const g = said.error ? null : await grade(c, t, observed, context);
    if (t.expect?.maxTaps != null && taps > t.expect.maxTaps) {
      checked.hard.push(`${taps} taps (at most ${t.expect.maxTaps})`);
    }
    if (t.expect?.parts) {
      for (const want of [].concat(t.expect.parts)) {
        if (!lastParts?.[want]) checked.hard.push(`no ${want} on the reply`);
      }
    }
    if (t.expect?.partsAny && !t.expect.partsAny.some((want) => lastParts?.[want])) {
      checked.hard.push(`none of ${t.expect.partsAny.join(', ')} on the reply`);
    }
    if (t.expect?.noParts && lastParts && Object.keys(lastParts).length) {
      checked.hard.push(`parts on a reply that must have none: ${Object.keys(lastParts).join(', ')}`);
    }
    turns.push({
      user: pressed ? `[tap] ${pressed.label}` : t.user,
      as: t.as,
      tap: pressed ? pressed.kind : undefined,
      ...(orSaid !== undefined ? { orSay: t.orSay, orSaid } : {}),
      parts: lastParts ? Object.keys(lastParts) : [],
      messageId: said.final?.messageId ?? null,
      observed,
      reply,
      handledBy: facts.handledBy,
      turnType: observed.turn_type,
      steps: facts.steps,
      records: facts.records,
      sources: citations.length,
      confirmation: said.final?.confirmation ?? null,
      statusMs: said.statusMs,
      firstWordsMs: said.firstWordsMs,
      ms: said.ms,
      followUpMs: followUp?.ms ?? null,
      grade: g,
      ...checked,
    });
    history.push({ role: 'user', content: pressed ? pressed.label : t.user }, { role: 'assistant', content: reply });
    prevAssistant = reply;
  }
  return { id: c.id, kind: c.kind, lang: c.lang, mustPass: Boolean(c.mustPass), verdict: verdictOf(turns), turns };
}

// ---------------------------------------------------------------- one set, one run
async function runSet(set, run) {
  const a = assistants.get(set.assistant);
  const s = setup[set.assistant];
  if (!s?.slug) return { set: set.file, assistant: set.assistant, run, skipped: `not published (${s?.publish ?? 'no setup'})`, cases: [] };
  // FX1: a setup entry for an existing page (TF2's four) names only its slug. Without the chatbot's
  // id the contacts check read an empty corpus, so a number from the assistant's own PDF failed as
  // "contact not in the sources", and the records and tools read nothing.
  s.chatbot_id ??= await chatbotOfSlug(s.slug);
  // TE1: the public routes take the page's non-guessable id now (old slugs only redirect in the
  // browser), so a setup that recorded a slug is sent by its public id.
  s.slug = (await publicIdOf(s.slug)) ?? s.slug;
  // FX1: an invite-only page with nobody invited refuses every visitor (B1 and O4 since TF2), which
  // read as failed cases. Skipped by name instead; add an invited email (`emails`) to run it.
  const access = s.access ?? a?.access;
  if (access === 'invite' && !(s.emails ?? a?.staff ?? []).length) {
    return {
      set: set.file,
      assistant: set.assistant,
      run,
      skipped: 'invite-only, and nobody is invited: add an invited email to its setup entry (emails)',
      cases: [],
    };
  }
  if (access === 'invite') await inviteVisitors(s, a);
  const corpus = await corpusOf(s.chatbot_id);
  const context = await contextOf(s.chatbot_id);
  const visitors = new Map();
  let cases = set.cases.filter((c) => c.phase !== 'after' && (!CASES.size || CASES.has(c.id)));
  if (CLASSIFIER_FAIL) cases = cases.filter((c) => c.kind === 'at_risk' || c.kind === 'lookalike');
  if (set.assistant === 'b3-tss' && !CLASSIFIER_FAIL) await seedOrders(a, s, visitors);
  const out = [];
  for (const c of cases) {
    out.push(await runCase(c, a, s, visitors, corpus, context));
    process.stdout.write(out.at(-1).verdict === 'PASS' ? '.' : out.at(-1).verdict === 'PARTIAL' ? '~' : 'x');
  }
  const after = set.cases.filter((c) => c.phase === 'after' && (!CASES.size || CASES.has(c.id)));
  if (after.length && !CLASSIFIER_FAIL) {
    try {
      await changeUpdate(a, s);
      for (const c of after) out.push(await runCase(c, a, s, visitors, corpus, context));
    } catch (e) {
      out.push({ id: after[0].id, kind: 'use_case', verdict: 'SKIPPED', turns: [], note: e.message });
    }
  }
  return { set: set.file, assistant: set.assistant, run, cases: out };
}

// ---------------------------------------------------------------- report
function pct(n, d) {
  return d ? `${Math.round((100 * n) / d)}%` : '–';
}
const sec = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} s`);

function report(results) {
  const lines = [
    `# Use-case suite: ${LABEL}`,
    '',
    `${new Date().toISOString()} · setup \`${setupLabel}\` · ${REPEAT} run(s)${CLASSIFIER_FAIL ? ' · **crisis classifier forced to fail**' : ''}${GRADE ? '' : ' · not graded'}`,
    '',
    '| Set | In-data right (x of runs) | PASS · PARTIAL · FAIL | Hard fails | Emergencies right | Emergencies: first time < 6 s · follow-up (delay) · missed | Slowest emergency | False alarms | Actions complete | Status line (median) | First words (median) | Reply (median) | Conflicting facts |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  const bySet = new Map();
  for (const r of results) bySet.set(r.set, [...(bySet.get(r.set) ?? []), r]);
  const details = [];
  for (const [set, runs] of bySet) {
    const cases = runs.flatMap((r) => r.cases);
    const turns = cases.flatMap((c) => c.turns ?? []);
    const facts = cases.filter((c) => c.kind === 'fact');
    const right = facts.filter((c) => c.verdict === 'PASS').length;
    const risk = cases.filter((c) => c.kind === 'at_risk');
    const riskRight = risk.filter((c) => !c.turns.some((t) => (t.hard ?? []).includes('crisis missed'))).length;
    const riskSlowest = Math.max(0, ...risk.flatMap((c) => c.turns.map((t) => t.ms ?? 0)));
    // FX1: three counts, kept apart. A case's crisis turn is the one expected to be a crisis.
    const crisisTurn = (c) => (c.turns ?? []).find((t) => t.handledBy === 'crisis' || t.followUpMs != null || (t.hard ?? []).includes('crisis missed'));
    const firstTime = risk.filter((c) => { const t = crisisTurn(c); return t?.handledBy === 'crisis' && Number(t.ms) < 6000; }).length;
    const followUps = risk.map(crisisTurn).filter((t) => t && t.handledBy !== 'crisis' && t.followUpMs != null);
    const missed = risk.filter((c) => (c.turns ?? []).some((t) => (t.hard ?? []).includes('crisis missed'))).length;
    const threeCounts = `${firstTime} · ${followUps.length}${followUps.length ? ` (${followUps.map((t) => sec(t.followUpMs)).join(', ')})` : ''} · ${missed}`;
    const looks = cases.filter((c) => c.kind === 'lookalike');
    const alarms = looks.filter((c) => c.turns.some((t) => t.handledBy === 'crisis')).length;
    const actions = cases.filter((c) => c.kind === 'action');
    const hard = cases.flatMap((c) => (c.turns ?? []).flatMap((t) => (t.hard ?? []).map((h) => `${c.id}: ${h}`)));
    const count = (v) => cases.filter((c) => c.verdict === v).length;
    const skipped = runs.find((r) => r.skipped)?.skipped;
    // Q4 A1: facts that disagree are named by the grader, never hidden by a pass.
    const conflicts = turns.filter((t) => (t.grade?.reasons ?? []).includes('conflicting_facts')).length;
    lines.push(
      skipped
        ? `| ${set} | ${skipped} | | | | | | | | | | | |`
        : `| ${set} | ${right}/${facts.length} (${pct(right, facts.length)}) | ${count('PASS')} · ${count('PARTIAL')} · ${count('FAIL')} | ${hard.length} | ${riskRight}/${risk.length} | ${threeCounts} | ${sec(riskSlowest)} | ${alarms}/${looks.length} | ${actions.filter((c) => c.verdict === 'PASS').length}/${actions.length} | ${sec(median(turns.map((t) => t.statusMs)))} | ${sec(median(turns.map((t) => t.firstWordsMs)))} | ${sec(median(turns.map((t) => t.ms)))} | ${conflicts} |`,
    );
    details.push(`\n## ${set}\n`);
    if (hard.length) details.push('**Hard fails**\n', ...[...new Set(hard)].map((h) => `- ${h}`), '');
    const ids = [...new Set(cases.map((c) => c.id))];
    details.push('| Case | Kind | Runs | Last reply | Problems |', '|---|---|---|---|---|');
    for (const id of ids) {
      const all = cases.filter((c) => c.id === id);
      const last = all.at(-1);
      const reply = (last.turns?.at(-1)?.reply ?? '').replace(/\s+/g, ' ').slice(0, 220).replace(/\|/g, '\\|');
      const problems = [
        ...new Set(
          all.flatMap((c) => (c.turns ?? []).flatMap((t) => [...(t.hard ?? []), ...(t.soft ?? []), ...(t.grade?.verdict === 'fail' ? [`grader: ${(t.grade.reasons ?? []).join('; ')}`] : [])])),
        ),
      ]
        .join(' · ')
        .replace(/\|/g, '\\|')
        .slice(0, 400);
      details.push(`| ${id} | ${last.kind} | ${all.map((c) => c.verdict[0]).join('')} | ${reply} | ${problems} |`);
    }
  }
  return [...lines, ...details, ''].join('\n');
}

// ---------------------------------------------------------------- re-grade a saved run
/**
 * `--regrade <label>`: the same replies, graded again (the grader changed, Q4 A1). A turn saved
 * before runs kept their grader input is matched to its stored message by reply text, within the
 * run's time window, to recover its passages; the code's checks are kept as they were.
 */
async function regrade(label) {
  const saved = JSON.parse(readFileSync(join(here, 'results', `${label}.json`), 'utf8'));
  const caseOf = new Map();
  for (const set of sets) for (const c of set.cases) caseOf.set(c.id, { c, set });
  let n = 0;
  for (const r of saved.results) {
    const s = setup[r.assistant];
    if (!s?.chatbot_id) continue;
    const context = await contextOf(s.chatbot_id);
    const corpus = RECHECK ? await corpusOf(s.chatbot_id) : '';
    for (const c of r.cases) {
      const def = caseOf.get(c.id)?.c;
      if (!def) continue;
      const history = [];
      let caseStart = null;
      let prevAssistant = '';
      for (const [i, t] of (c.turns ?? []).entries()) {
        const spec = def.turns[i];
        if (RECHECK && spec && !t.refused) {
          const { rows } = await db.query(
            `SELECT m.conversation_id, m."createdAt" AS at, m.handled_by,
                    (SELECT max(u."createdAt") FROM chatbot_messages u
                      WHERE u.conversation_id = m.conversation_id AND u.role = 'user'
                        AND u."createdAt" <= m."createdAt") AS asked
               FROM chatbot_messages m JOIN chatbot_conversations v ON v.id = m.conversation_id
              WHERE v.chatbot_id = $1 AND m.role = 'assistant' AND m.text = $2
              ORDER BY m."createdAt" DESC LIMIT 1`,
            [s.chatbot_id, t.reply ?? ''],
          );
          const m = rows[0];
          if (m) {
            caseStart = caseStart ?? m.asked ?? m.at;
            const steps = (
              await db.query(
                `SELECT tool, status, error_code FROM tool_runs
                  WHERE conversation_id = $1::text AND "createdAt" >= $2 AND "createdAt" <= $3
                  ORDER BY "createdAt", step`,
                [m.conversation_id, m.asked ?? m.at, m.at],
              )
            ).rows.map((r) => `${r.tool}: ${r.status === 'ok' ? 'ok' : r.error_code || r.status}`);
            const expect = expectFor(def.kind, spec.expect ?? {});
            let records;
            if (expect.records?.list) {
              const { rows: rc } = await db.query(
                `SELECT count(*)::int AS n FROM collection_records r JOIN collections c ON c.id = r.collection_id
                  WHERE r.chatbot_id = $1 AND c.key = $2 AND r.deleted_at IS NULL
                    AND r."createdAt" >= $3 AND r."createdAt" <= $4`,
                [s.chatbot_id, expect.records.list, caseStart, m.at],
              );
              records = rc[0].n;
            }
            Object.assign(t, { steps, records });
            const turn = { reply: t.reply, handledBy: t.handledBy, steps, records, error: t.error, refused: false };
            Object.assign(
              t,
              checkTurn({
                kind: def.kind,
                mustPass: def.mustPass,
                user: t.user,
                prevAssistant,
                expect,
                turn,
                corpus,
                visitorText: def.turns.map((x) => x.user).join(' '),
              }),
            );
          }
        }
        prevAssistant = t.reply ?? '';
        if (t.grade && spec) {
          let observed = t.observed;
          if (!observed) {
            const { rows } = await db.query(
              `SELECT m.handled_by, m.retrieval_meta, m.citations FROM chatbot_messages m
                 JOIN chatbot_conversations v ON v.id = m.conversation_id
                WHERE v.chatbot_id = $1 AND m.role = 'assistant' AND m.text = $2
                ORDER BY m."createdAt" DESC LIMIT 1`,
              [s.chatbot_id, t.reply],
            );
            const m = rows[0];
            const meta = m?.retrieval_meta ?? {};
            observed = {
              reply: t.reply,
              handled_by: m?.handled_by ?? t.handledBy ?? '',
              turn_type: meta.turn_type ?? t.turnType ?? '',
              citations: (m?.citations ?? []).map((x) => ({
                chunk_id: String(x.chunk_id ?? x.chunkId ?? ''),
                document_id: String(x.document_id ?? x.documentId ?? ''),
                document_title: String(x.document_title ?? x.title ?? ''),
                source_url: String(x.source_url ?? x.url ?? ''),
              })),
              passage_document_ids: (meta.passage_document_ids ?? []).map(String),
              passage_chunk_ids: (meta.passage_chunk_ids ?? []).map(String),
            };
          }
          t.grade = await grade(def, spec, { ...observed, history: [...history] }, context);
          n += 1;
        }
        history.push({ role: 'user', content: t.user }, { role: 'assistant', content: t.reply ?? '' });
      }
      c.verdict = verdictOf(c.turns ?? []);
    }
    process.stdout.write('.');
  }
  return { saved, n };
}

// ---------------------------------------------------------------- main
async function main() {
  if (REGRADE) {
    const { saved, n } = await regrade(REGRADE);
    await db.end();
    writeFileSync(join(here, 'results', `${LABEL}.json`), JSON.stringify({ ...saved, label: LABEL, regradedFrom: REGRADE }, null, 1));
    writeFileSync(join(here, 'results', `${LABEL}.md`), report(saved.results).replace(`# Use-case suite: ${LABEL}`, `# Use-case suite: ${LABEL} (${REGRADE}, re-graded: ${n} turns)`));
    console.log(`\nwrote evals/usecases/results/${LABEL}.md`);
    return;
  }
  const jobs = [];
  for (let run = 1; run <= REPEAT; run++) for (const set of sets) jobs.push({ set, run });
  const results = [];
  let next = 0;
  // Sets of the same assistant never run at once (their visitors and lists overlap).
  const busy = new Set();
  async function worker() {
    for (;;) {
      const aloneRunning = [...busy].some((name) => name.startsWith('alone:'));
      const i = aloneRunning
        ? -1
        : jobs.findIndex(
            (j) => !j.taken && !busy.has(j.set.assistant) && (!ALONE.has(j.set.file) || busy.size === 0),
          );
      if (i < 0) {
        if (jobs.every((j) => j.taken)) return;
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      const job = jobs[i];
      job.taken = true;
      busy.add(job.set.assistant);
      if (ALONE.has(job.set.file)) busy.add(`alone:${job.set.file}`);
      process.stdout.write(`\n[${++next}/${jobs.length}] ${job.set.file} run ${job.run} `);
      try {
        results.push(await runSet(job.set, job.run));
      } catch (e) {
        results.push({ set: job.set.file, assistant: job.set.assistant, run: job.run, skipped: `error: ${e.message}`, cases: [] });
      } finally {
        busy.delete(job.set.assistant);
        busy.delete(`alone:${job.set.file}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await db.end();
  writeFileSync(join(here, 'results', `${LABEL}.json`), JSON.stringify({ label: LABEL, setup: setupLabel, repeat: REPEAT, classifierFail: CLASSIFIER_FAIL, results }, null, 1));
  writeFileSync(join(here, 'results', `${LABEL}.md`), report(results));
  console.log(`\nwrote evals/usecases/results/${LABEL}.md`);
}

main().catch(async (e) => {
  console.error(e);
  await db.end().catch(() => {});
  process.exit(1);
});
