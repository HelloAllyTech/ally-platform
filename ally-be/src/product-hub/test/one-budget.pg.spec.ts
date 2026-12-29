import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-30: the one budget's sums in Postgres. Every test is rolled back. */
describePg('One budget for every agent, in Postgres (12-30)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let budget: AgentsBudgetService;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
  }, 60_000);
  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });
  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.connect();
    await q.startTransaction();
    budget = new AgentsBudgetService({
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
    } as never);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  /** A million prompt tokens of a model no table knows: $5. */
  const call = (task: string, daysAgo = 0) =>
    q.query(
      `INSERT INTO llm_usage ("service", "provider", "model", "task", "promptTokens", "occurredAt")
       VALUES ('llm', 'nobody', 'no-such-model', $1, 1000000, now() - make_interval(days => $2))`,
      [task, daysAgo],
    );

  it('reads the total from Settings', async () => {
    await q.query(
      `INSERT INTO "product_hub_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
    );
    const set = (usd: number) =>
      q.query(
        `UPDATE "product_hub_settings" SET "hubAgent" = "hubAgent" || $1::jsonb WHERE "id" = 1`,
        [JSON.stringify({ sharedMonthlyUsd: usd })],
      );
    await set(200);
    expect(await budget.limitUsd()).toBe(200);
    await set(0);
    expect(await budget.limitUsd()).toBeNull();
  });

  it("puts each call with its agent, and leaves out evals, others' work and last month", async () => {
    const before = await budget.spend();
    await call('product_hub_generator');
    await call('product_hub_interview');
    await call('pm_agent_lane');
    await call('product_hub_pm_agent_shadow');
    await call('strategy_agent_writer');
    await call('strategy_agent_eval_judge');
    await call('debrief');
    await call('product_hub_generator', 40);
    const after = await budget.spend();
    const more = (k: 'hub' | 'pm' | 'strategy') => after.by[k] - before.by[k];
    // A Hub run's own figure may already be the larger record in this database.
    expect(more('hub')).toBeLessThanOrEqual(10.001);
    expect(after.by.hub).toBeGreaterThanOrEqual(10);
    expect(more('pm')).toBeCloseTo(10, 3);
    expect(more('strategy')).toBeCloseTo(5, 3);
  });

  it('counts the search fees of the watch list, which are billed on top of the words', async () => {
    const before = await budget.spend();
    await q.query(
      `INSERT INTO llm_usage ("service", "provider", "model", "task", "occurredAt", "metadata")
       VALUES ('llm', 'gemini', 'gemini-2.5-flash', 'product_hub_generator', now(), $1)`,
      [
        JSON.stringify({
          aiTaskId: 'product-hub-watch-search',
          grounding: { queries: 1, feeUsd: 0.035 },
        }),
      ],
    );
    const after = await budget.spend();
    expect(after.by.hub - before.by.hub).toBeCloseTo(0.035, 4);
  });

  it('counts what a run still going holds', async () => {
    const before = await budget.spend();
    await q.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "capUsd", "toolSpendUsd")
       VALUES ('manual', 'running', 3, 0.5)`,
    );
    const after = await budget.spend();
    expect(after.by.hub - before.by.hub).toBeCloseTo(3.5, 3);
  });
});
