import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { GeneratorStore } from '../generator/generator.store';
import { RoadmapOrderStore } from '../roadmap-order/roadmap-order.store';

/**
 * 12-23, against real Postgres: the Roadmap order's SQL, and the read that packs a rejected PRD.
 * Rows it writes are deleted afterwards. Runs only when `PRODUCT_HUB_TEST_DB` names a database
 * migrated to the latest migration; skipped in CI.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;
const CODES = ['TEST-ORD-1', 'TEST-ORD-2'];

describePg('Roadmap order store, in Postgres (12-23)', () => {
  let ds: DataSource;
  let store: RoadmapOrderStore;
  const started = new Date();

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    store = new RoadmapOrderStore(ds);
  }, 60_000);

  afterAll(async () => {
    await ds.query(
      `DELETE FROM "product_hub_roadmap_order" WHERE "code" = ANY($1)`,
      [CODES],
    );
    await ds.query(
      `DELETE FROM "product_hub_roadmap_order_passes" WHERE "fingerprint" = 'test-order-pg'`,
    );
    await ds.destroy();
  });

  const mine = async () =>
    (await store.rows()).filter((r) => CODES.includes(r.code));

  it('writes places, updates them, and reads them in order', async () => {
    const at = new Date('2026-12-23T10:00:00Z');
    await store.write(() => [
      {
        code: CODES[0],
        position: 9002,
        reason: 'First.',
        pinnedBy: null,
        pinnedAt: null,
      },
      {
        code: CODES[1],
        position: 9001,
        reason: null,
        pinnedBy: 7,
        pinnedAt: at,
      },
    ]);
    let rows = await mine();
    expect(rows.map((r) => r.code)).toEqual([CODES[1], CODES[0]]);
    expect(rows[0]).toMatchObject({ pinnedBy: 7, reason: null });
    expect(new Date(rows[0].pinnedAt!).getTime()).toBe(at.getTime());
    await store.write((now) =>
      now
        .filter((r) => r.code === CODES[1])
        .map((r) => ({ ...r, position: 9003, pinnedBy: null, pinnedAt: null })),
    );
    rows = await mine();
    expect(rows.map((r) => r.position)).toEqual([9002, 9003]);
    expect(rows[1].pinnedBy).toBeNull();
  });

  it('keeps each pass, and counts the ones of the last day', async () => {
    const before = await store.passesSince(started);
    await store.addPass({
      status: 'failed',
      fingerprint: 'test-order-pg',
      items: 2,
      model: null,
      costUsd: 0.01,
      error: 'x'.repeat(400),
    });
    expect(await store.passesSince(started)).toBe(before + 1);
    expect(await store.lastPass()).toMatchObject({
      status: 'failed',
      fingerprint: 'test-order-pg',
    });
  });

  it('reads PRD facts and rejected PRDs without error', async () => {
    const [{ codes }] = await ds.query(
      `SELECT COALESCE(array_agg("code"), '{}') AS codes FROM "product_hub_opportunities"`,
    );
    expect(await store.prdFacts(codes)).toBeInstanceOf(Map);
    const [{ ids }] = await ds.query(
      `SELECT COALESCE(array_agg("id"), '{}') AS ids FROM "product_hub_owner_decisions" WHERE "decidedAt" IS NOT NULL`,
    );
    const out = await new GeneratorStore(ds).rejectedPrds(ids);
    for (const x of out.values()) expect(x.title).toBeTruthy();
  });
});
