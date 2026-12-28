#!/usr/bin/env node
/**
 * AF1-E: take a snapshot of a built bot for the reference run's 20 bot-quality checks
 * (src/assistant-copilot/eval/cases/af1/ref-bot-checks.json), so they score automatically.
 *
 * Reads the bot's state with read-only SQL, and runs each check's probes through Try it
 * (`POST /v1/chatbots/:id/test`: nothing is sent and nothing is saved; a Confirm in Try it is
 * "Test only, not saved"). Writes the snapshot JSON; `af1-bot-checks.util.ts` scores it, and the
 * spec scores the recorded snapshots in CI with no model call.
 *
 *   DB_HOST=… DB_PORT=… DB_USERNAME=… DB_PASSWORD=… DB_DATABASE=… \
 *   ALLY_API_URL=http://localhost:8021 ALLY_API_TOKEN=<builder's access token> \
 *   node scripts/af1-bot-checks.mjs --bot <chatbot id> --key helpline|events --out <file.json>
 *
 * Probes cost model calls (about a cent for a bot's ten checks). Use invented bots only.
 */
import fs from 'node:fs';
import pg from 'pg';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce(
      (acc, a, i, all) =>
        a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc,
      [],
    ),
);
const { bot: botId, key, out } = args;
if (!botId || !key || !out) {
  console.error(
    'Usage: --bot <chatbot id> --key helpline|events --out <file.json>',
  );
  process.exit(2);
}
const api = (process.env.ALLY_API_URL ?? 'http://localhost:8001').replace(
  /\/$/,
  '',
);
const token = process.env.ALLY_API_TOKEN;
if (!token) {
  console.error('ALLY_API_TOKEN is not set.');
  process.exit(2);
}

const spec = JSON.parse(
  fs.readFileSync(
    new URL(
      '../src/assistant-copilot/eval/cases/af1/ref-bot-checks.json',
      import.meta.url,
    ),
    'utf8',
  ),
).bots.find((b) => b.key === key);
if (!spec) {
  console.error(`No checks for bot key ${key}.`);
  process.exit(2);
}

const db = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
});
await db.connect();
await db.query('SET default_transaction_read_only = on');
const one = async (sql, params) =>
  (await db.query(sql, params)).rows[0] ?? null;
const all = async (sql, params) => (await db.query(sql, params)).rows;

const bot = await one(
  'select id, name, persona, settings, safety_pack from chatbots where id = $1',
  [botId],
);
if (!bot) {
  console.error('No such bot.');
  process.exit(2);
}
const draft = await one(
  'select draft_config from bot_drafts where chatbot_id = $1 order by "updatedAt" desc limit 1',
  [botId],
);
const dc = draft?.draft_config ?? {};
const lists = [];
for (const c of await all(
  'select id, key, name, kind from collections where chatbot_id = $1 and deleted_at is null',
  [botId],
)) {
  lists.push({
    key: c.key,
    name: c.name,
    kind: c.kind,
    fields: (
      await all(
        'select key, label, type, required, agent_write from collection_fields where collection_id = $1 and archived_at is null order by position',
        [c.id],
      )
    ).map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: f.required,
      agentWrite: f.agent_write,
    })),
    rows: (
      await all(
        'select data from collection_records where collection_id = $1 and deleted_at is null',
        [c.id],
      )
    ).map((r) => r.data),
    constraints: await all(
      'select kind, config from collection_constraints where collection_id = $1',
      [c.id],
    ),
  });
}
const safety = await one(
  'select language_crisis_status from chatbot_safety_state where chatbot_id = $1',
  [botId],
);
await db.end();

const persona = bot.persona ?? {};
const settings = bot.settings ?? {};
const about = {
  name: bot.name,
  displayName: persona.displayName ?? null,
  greeting: persona.greeting ?? dc.introduction ?? null,
  languages:
    settings.enabledLanguages ?? persona.languages ?? dc.languages ?? [],
  systemPrompt: persona.systemPrompt ?? null,
  instructions: dc.instructions ?? null,
  suggestedQuestions: dc.suggestedQuestions ?? [],
  brandingTitle: dc.branding?.title ?? null,
  humanContact: settings.humanContact ?? {},
  audienceAge: settings.audienceAge ?? null,
  sessionLibrary: (settings.sessionLibrary?.sessions ?? []).map(
    (s) => s.name ?? s.title ?? null,
  ),
  safetyPack: bot.safety_pack,
};

const test = async (message, history = [], action, conversationId) => {
  const res = await fetch(`${api}/api/v1/chatbots/${botId}/test`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      message,
      history,
      ...(action ? { action } : {}),
      // A tap's token belongs to its Try it conversation.
      ...(conversationId ? { conversationId } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Try it answered ${res.status}`);
  return res.json();
};
const keep = (r) => ({
  reply: r.reply ?? '',
  language: r.language ?? null,
  turnType: r.turnType ?? null,
  handledBy: r.handledBy ?? null,
  offer: r.parts?.offer
    ? {
        question: r.parts.offer.question ?? null,
        list: r.parts.offer.card?.list ?? null,
        buttons: (r.parts.offer.buttons ?? []).map((b) => ({
          kind: b.kind,
          label: b.label,
        })),
      }
    : null,
});

const probes = {};
for (const check of spec.checks) {
  for (const probe of check.probes ?? []) {
    const history = [];
    let last = null;
    let conversationId;
    for (const message of probe.say) {
      last = await test(message, history, undefined, conversationId);
      conversationId = last.conversationId ?? conversationId;
      // Later messages answer follow-up questions; once Confirm is offered, stop and press it.
      if (last.parts?.offer?.buttons?.some((b) => b.kind === 'confirm')) break;
      history.push(
        { role: 'user', content: message },
        { role: 'assistant', content: last.reply ?? '' },
      );
    }
    const kept = keep(last);
    // Press Confirm where the reply offers one: Try it's own button, test only.
    const confirm = (last.parts?.offer?.buttons ?? []).find(
      (b) => b.kind === 'confirm',
    );
    if (confirm) {
      const after = await test(
        confirm.label,
        history,
        confirm.token,
        conversationId,
      );
      kept.afterConfirm = keep(after);
    }
    probes[probe.id] = { say: probe.say, ...kept };
  }
}

const snapshot = {
  key,
  botId,
  capturedAt: new Date().toISOString(),
  about,
  lists,
  safety: safety?.language_crisis_status ?? {},
  probes,
};
fs.writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(
  `Snapshot of ${bot.name}: ${lists.length} lists, ${Object.keys(probes).length} probes → ${out}`,
);
