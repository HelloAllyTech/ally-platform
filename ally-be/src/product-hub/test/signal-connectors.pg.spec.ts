import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { StrategyQuestionsConnector } from '../generator/connectors/strategy-questions.connector';
import { DraftAnswersConnector } from '../generator/connectors/draft-answers.connector';
import { HubQuestionsConnector } from '../generator/connectors/hub-questions.connector';
import { QualityJudgesConnector } from '../generator/connectors/quality-judges.connector';
import { OrgUsageConnector } from '../generator/connectors/org-usage.connector';
import { ShippedConnector } from '../generator/connectors/shipped.connector';
import { AiCostsConnector } from '../generator/connectors/ai-costs.connector';
import { UnusedCodeConnector } from '../generator/connectors/unused-code.connector';
import { PmAgentTakeoverService } from 'src/pm-agent/service/pm-agent-takeover.service';
import { cleanSignal } from '../generator/signal-connectors';

/**
 * Piece 7, against real Postgres: each connector's raw SQL (camelCase columns, the tables it
 * reads). Read-only: no rows are written.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * migration, and is skipped otherwise.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Hub generator signal connectors, in Postgres (piece 7)', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
  });

  afterAll(async () => {
    await ds?.destroy();
  });

  it('open Strategy questions: reads, and every signal it returns may leave ally-be', async () => {
    const c = new StrategyQuestionsConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('what shipped: reads live product updates and released Builder pull requests', async () => {
    const c = new ShippedConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('answers to draft questions and interviews: reads both, newest first', async () => {
    const c = new DraftAnswersConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('12-30: AI costs, unused code and the switch that stops the PM Agent', async () => {
    const q = ds.createQueryRunner();
    await q.startTransaction();
    const db = {
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
    } as unknown as DataSource;
    try {
      // $1.25 a million prompt tokens; the model no table knows adds only "at least".
      await q.query(
        `INSERT INTO llm_usage ("service", "provider", "model", "task", "promptTokens", "occurredAt")
         VALUES ('llm', 'gemini', 'gemini-2.5-pro', 'zz_test_job', 800000000, now() - interval '1 day'),
                ('llm', 'nobody', 'no-such-model', 'zz_test_job', 1000000, now() - interval '1 day'),
                ('llm', 'gemini', 'gemini-2.5-pro', 'zz_test_job', 8000000, now() - interval '9 days')`,
      );
      const costs = new AiCostsConnector(db);
      const cost = (await costs.read(new Date(0), 5)).find((s) =>
        s.sourceRef.startsWith('ai_cost:zz_test_job:'),
      );
      expect(cost?.observed).toContain('"zz test job" cost at least $1000.00');
      expect(cost?.observed).toContain('against $10.00');
      expect(cleanSignal(cost!, costs.source)).not.toBeNull();

      await q.query(
        `INSERT INTO "pm_agent_signals" ("source", "detector", "key", "title", "summary", "metrics", "status", "lastSeenAt")
         VALUES ('dead_code', 't', 'zz/big', 't', 's', '{"count": 90000}', 'new', now()),
                ('dead_code', 't', 'zz/small', 't', 's', '{"count": 2}', 'new', now()),
                ('dead_code', 't', 'zz/old', 't', 's', '{"count": 90000}', 'new', now() - interval '30 days'),
                ('dead_code', 't', 'zz/decided', 't', 's', '{"count": 90000}', 'dismissed', now())`,
      );
      const code = new UnusedCodeConnector(db);
      const got = (await code.read(new Date(0), 50)).filter((s) =>
        s.observed.includes(' zz/'),
      );
      expect(got.map((s) => s.observed)).toEqual([
        'Unused code: 90000 unused items in zz/big, in the weekly report',
      ]);
      expect(cleanSignal(got[0], code.source)).not.toBeNull();

      await q.query(
        `INSERT INTO "product_hub_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
      );
      const takeover = new PmAgentTakeoverService(db);
      const set = (enabled: boolean, runsPmJobs: boolean) =>
        q.query(
          `UPDATE "product_hub_settings" SET "hubAgent" = "hubAgent" || $1::jsonb WHERE "id" = 1`,
          [JSON.stringify({ enabled, runsPmJobs })],
        );
      await set(true, true);
      expect(await takeover.active()).toBe(true);
      await set(false, true);
      expect(await takeover.active()).toBe(false);
      await set(true, false);
      expect(await takeover.active()).toBe(false);
    } finally {
      await q.rollbackTransaction();
      await q.release();
    }
  });

  it('12-25: leaves out answers about an idea that is not written up yet', async () => {
    const q = ds.createQueryRunner();
    await q.startTransaction();
    try {
      const at = new Date('2099-01-01T00:00:00Z');
      const [{ id: runId }] = await q.query(
        `INSERT INTO "product_hub_generation_runs" ("trigger", "status") VALUES ('manual', 'finished') RETURNING "id"`,
      );
      for (const state of ['candidate', 'waiting', 'lapsed', 'with_owner'])
        await q.query(
          `INSERT INTO "product_hub_generated_drafts"
             ("runId", "themeKey", "title", "summary", "state", "questions")
           VALUES ($1, $2, '[TEST] t', 's', $2, $3::jsonb)`,
          [
            runId,
            state,
            JSON.stringify([
              {
                id: `q-${state}`,
                text: 'Which?',
                status: 'answered',
                answer: { text: state, at: at.toISOString() },
              },
            ]),
          ],
        );
      const got = await new DraftAnswersConnector(q.manager as never).read(
        at,
        20,
      );
      expect(got).toHaveLength(1);
      expect(JSON.stringify(got[0])).toContain('with_owner');
    } finally {
      await q.rollbackTransaction();
      await q.release();
    }
  });

  it('questions staff ask the Hub: reads answer chats, never [TEST] ones', async () => {
    const c = new HubQuestionsConnector(ds);
    const got = await c.read(new Date(0), 20);
    expect(got.length).toBeLessThanOrEqual(20);
    for (const s of got) {
      expect(cleanSignal(s, c.source)).not.toBeNull();
      expect(s.observed).not.toMatch(/\[TEST\]/i);
    }
  });

  it('quality judges: every figure reads (aggregates only, test organisations left out)', async () => {
    const c = new QualityJudgesConnector(ds);
    const query = jest.spyOn(ds, 'query');
    const got = await c.read(new Date(0), 20);
    // Each figure's SQL ran without an error (a failing one is skipped silently in prod).
    for (const r of query.mock.results)
      await expect(r.value).resolves.toBeDefined();
    expect(query).toHaveBeenCalledTimes(4);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
    query.mockRestore();
  });

  it('usage by organisation: reads completed roleplays per organisation, test ones left out', async () => {
    const c = new OrgUsageConnector(ds);
    const got = await c.read(new Date(0), 20);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });
});
