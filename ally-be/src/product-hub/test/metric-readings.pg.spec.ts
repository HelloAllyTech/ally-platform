import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { MetricReadingsStore } from '../shelf/metric-readings.store';
import { MetricsStore } from '../shelf/metrics.store';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-30: metrics Ally reads by itself, in Postgres. Every test is rolled back. */
describePg('Metrics Ally reads by itself, in Postgres (12-30)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let store: MetricReadingsStore;
  let metrics: MetricsStore;
  const now = new Date();
  const later = (days: number) => new Date(+now + days * 86_400_000);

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
    await q.query(`UPDATE "product_hub_metrics" SET "archivedAt" = now()`);
    const db = { query: (s: string, p?: unknown[]) => q.query(s, p) } as never;
    store = new MetricReadingsStore(db);
    metrics = new MetricsStore(db);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  it('is due at once, taken by one server, then a week later, or a day after a break', async () => {
    const reading = { key: 'practice_cost' as const };
    const id = await metrics.insert({ name: 'Cost', reading }, 1);
    await metrics.insert({ name: 'By hand' }, 1);
    expect(await store.claimDue(now)).toEqual([{ id, reading }]);
    expect(await store.claimDue(now)).toEqual([]);
    await store.done(id, now, null);
    expect(await store.claimDue(later(6))).toEqual([]);
    expect(await store.claimDue(later(7.1))).toHaveLength(1);
    await store.done(id, now, 'failed');
    expect((await metrics.readStates([id])).get(id)).toEqual({
      reading,
      readProblem: 'failed',
    });
    expect(await store.claimDue(later(1.1))).toHaveLength(1);
    // Read another way from now on: due at once, the last break forgotten.
    await metrics.update(id, { reading: { key: 'practice_rating' } });
    expect((await metrics.readStates([id])).get(id)?.readProblem).toBeNull();
    expect(await store.claimDue(now)).toHaveLength(1);
    await metrics.update(id, { name: 'Renamed', reading: null });
    expect(await store.claimDue(later(30))).toEqual([]);
  });

  it('remembers what the strategy said when it was linked (12-30)', async () => {
    const [section] = await q.query(
      `INSERT INTO strategy_sections ("key", "title") VALUES ('goal-spec', 'Aims') RETURNING "key"`,
    );
    const [e] = await q.query(
      `INSERT INTO strategy_elements ("sectionKey", "statement") VALUES ($1, 'Water more beds') RETURNING "id"`,
      [section.key],
    );
    const id = await metrics.insert({ name: 'Beds', goalId: e.id }, 1);
    const other = await metrics.insert({ name: 'No goal' }, 1);
    const goal = async () => (await metrics.goals([id, other])).get(id);
    expect(await goal()).toEqual({
      was: 'Water more beds',
      statement: 'Water more beds',
      section: 'Aims',
      inForce: true,
    });
    expect((await metrics.goals([id, other])).size).toBe(1);
    const say = (statement: string) =>
      q.query(`UPDATE strategy_elements SET "statement" = $2 WHERE "id" = $1`, [
        e.id,
        statement,
      ]);
    await say('Water fewer beds');
    // Another change to the metric is not a look at the strategy.
    await metrics.update(id, { name: 'Beds watered' });
    expect((await goal())?.was).toBe('Water more beds');
    await metrics.update(id, { goalId: e.id, unit: '%' });
    expect((await goal())?.was).toBe('Water fewer beds');
    await q.query(
      `UPDATE strategy_elements SET "retiredAt" = now() WHERE "id" = $1`,
      [e.id],
    );
    expect((await goal())?.inForce).toBe(false);
    await metrics.update(id, { goalId: null });
    expect(await goal()).toBeUndefined();
  });

  it('a value Ally read names nobody', async () => {
    const id = await metrics.insert({ name: 'Cost' }, 1);
    await metrics.addValue(id, { value: 2, measuredOn: '2026-12-01' }, 1);
    await metrics.addValue(id, { value: 3, measuredOn: '2026-12-08' }, null);
    expect((await metrics.values([id])).get(id)).toMatchObject([
      { value: 3, auto: true, byName: null },
      { value: 2, auto: false },
    ]);
  });

  it('counts an organisation only with enough of its people in enough weeks', async () => {
    const start = new Date('2026-12-07T00:00:00Z');
    const end = new Date('2026-12-28T00:00:00Z');
    const rule = { share: 50, people: 2, weeks: 2, start, end };
    const before = await store.activeOrgs(rule);
    const [org] = await q.query(
      `INSERT INTO tenants ("name", "code") VALUES ('Reading Spec', 'reading-spec') RETURNING id::text AS id`,
    );
    const [group] = await q.query(
      `SELECT id FROM groups WHERE name = 'LEARNER' LIMIT 1`,
    );
    const scenario = 1;
    const people: number[] = [];
    for (let i = 0; i < 4; i++) {
      const [u] = await q.query(
        `INSERT INTO users ("email", "name", "status", "username", "tenant_id")
         VALUES ($1, $1, 'ACTIVE', $1, $2) RETURNING id`,
        [`reading-spec-${i}@example.com`, org.id],
      );
      await q.query(
        `INSERT INTO user_groups ("userId", "groupId") VALUES ($1, $2)`,
        [u.id, group.id],
      );
      people.push(u.id);
    }
    const practise = (user: number, day: string) =>
      q.query(
        `INSERT INTO scenario_sessions
           ("counselorId", "tenant_id", "eventStatus", "endedAt", "createdAt", "roomId", "scenarioId")
         VALUES ($1, $2, 'COMPLETED', $3, $3, $4, $5)`,
        [
          user,
          org.id,
          `${day}T10:00:00Z`,
          `reading-spec-${user}-${day}`,
          scenario,
        ],
      );
    await practise(people[0], '2026-12-08');
    await practise(people[1], '2026-12-09');
    // One person twice is one person; a second week is still missing.
    await practise(people[0], '2026-12-15');
    await practise(people[0], '2026-12-16');
    expect(await store.activeOrgs(rule)).toBe(before);
    await practise(people[2], '2026-12-17');
    expect(await store.activeOrgs(rule)).toBe(before + 1);
    // Two of four is not enough for 60%.
    expect(await store.activeOrgs({ ...rule, share: 60, people: 1 })).toBe(
      await store.activeOrgs({ ...rule, share: 60, people: 2 }),
    );
    expect(await store.activeOrgs({ ...rule, share: 100 })).toBeLessThan(
      before + 1,
    );
  });
});
