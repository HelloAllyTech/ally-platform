import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource, type QueryRunner } from 'typeorm';
import { PmAgentPortHandOffService } from '../pm-agent-port-handoff.service';
import { PmAgentShadowService } from '../pm-agent-shadow.service';

/**
 * Chunk 13g G6 against real Postgres: the hand-off's raw SQL (the Hub note insert and its
 * `sourceRef` conflict, and the port's month spend), which a mocked spec cannot catch.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * schema, and is skipped otherwise (as in CI). Each test runs inside one transaction that is
 * rolled back.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('G6 PM Agent hand-off, in Postgres', () => {
  let ds: DataSource;
  let q: QueryRunner;
  const db = () => ({
    query: (sql: string, params?: unknown[]) => q.query(sql, params),
  });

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
  });

  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  it('copies a recommendation as a pm_agent note once, and counts primary spend only', async () => {
    const [{ id }] = await q.query(
      `INSERT INTO "pm_agent_shadow_runs" ("tsRunId", "capUsd", "inputs", "status", "shadowSpentUsd")
       VALUES ($1, 5, '{"primary":true}', 'finished', 0.75) RETURNING "id"`,
      [randomUUID()],
    );
    await q.query(
      `INSERT INTO "pm_agent_shadow_runs" ("tsRunId", "capUsd", "inputs", "status")
       VALUES ($1, 2, '{"primary":true}', 'running')`,
      [randomUUID()],
    );
    await q.query(
      `INSERT INTO "pm_agent_shadow_runs" ("tsRunId", "capUsd", "inputs", "status", "shadowSpentUsd")
       VALUES ($1, 5, '{}', 'finished', 9)`,
      [randomUUID()],
    );

    const shadow = new PmAgentShadowService(
      {} as never,
      {} as never,
      {} as never,
      db() as never,
      {} as never,
      {} as never,
    );
    const finding = {
      kind: 'recommendation',
      category: 'product',
      payload: { title: 'Cache the judge prompt', problem: 'Slow' },
    };
    expect(await shadow.copyToHub(id, [finding])).toBe(1);
    expect(await shadow.copyToHub(id, [finding])).toBe(0);
    const notes = await q.query(
      `SELECT "source", "authorUserId", "body" FROM "product_hub_notes" WHERE "sourceRef" = $1`,
      [`pm_port:${id}:1`],
    );
    expect(notes).toHaveLength(1);
    expect(notes[0].source).toBe('pm_agent');
    expect(notes[0].authorUserId).toBeNull();
    expect(notes[0].body).toContain('Cache the judge prompt');

    const handOff = new PmAgentPortHandOffService(
      { pmAgentPortPrimary: true } as never,
      {} as never,
      {} as never,
      db() as never,
    );
    const committed = await handOff.committedUsd(new Date());
    // 0.75 spent + 2 reserved, plus any primary rows already in this month (none in a test DB).
    expect(committed).toBeGreaterThanOrEqual(2.75);
    expect(committed).toBeLessThan(9);
  });
});
