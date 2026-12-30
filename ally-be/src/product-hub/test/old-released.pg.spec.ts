import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { copyOldReleased, readCodes } from '../old-roadmap/old-released.copy';

describe('the list of released codes', () => {
  it('takes each code once, upper-cased', () => {
    expect(readCodes(['opp-1', ' OPP-2 ', 'OPP-1'])).toEqual([
      'OPP-1',
      'OPP-2',
    ]);
  });
  it.each([[[]], [{}], [['OPP-1', 7]], [['1022']], [null]])(
    'refuses %j',
    (bad) => expect(() => readCodes(bad)).toThrow(/JSON list of codes/),
  );
});

/** 12-30, against real Postgres (`PRODUCT_HUB_TEST_DB`, skipped without it). */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;
const [HAND_SET, STAGE, OPEN, BUG, UNNAMED] = [1, 2, 3, 4, 5].map(
  (n) => `OPP-9999991${n}`,
);
const CODES = [HAND_SET, STAGE, OPEN, BUG, UNNAMED];

describePg('copying old released items (real Postgres)', () => {
  let ds: DataSource;
  let author: number;
  let goal: string;

  const clean = async () => {
    await ds.query(
      `DELETE FROM "product_hub_old_roadmap_imports" WHERE "code" = ANY($1)`,
      [CODES],
    );
    await ds.query(
      `DELETE FROM "product_hub_opportunities" WHERE "code" = ANY($1)`,
      [CODES],
    );
    await ds.query(
      `DELETE FROM "product_hub_ideas" WHERE "oldRoadmapCode" = ANY($1)`,
      [CODES],
    );
    await ds.query(
      `DELETE FROM "product_hub_old_roadmap_refreshes" WHERE "model" = 'none'`,
    );
    await ds.query(
      `DELETE FROM "roadmap_opportunities" WHERE "code" = ANY($1)`,
      [CODES],
    );
  };
  const add = (code: string, over: Record<string, unknown> = {}) => {
    const row = {
      code,
      description: `[TEST] ${code}\nWhy it helps`,
      type: 'idea',
      productGoal: goal,
      updatedBy: author,
      stage: 'new',
      createdBy: author,
      ...over,
    };
    const k = Object.keys(row);
    return ds.query(
      `INSERT INTO "roadmap_opportunities" (${k.map((x) => `"${x}"`).join()})
       VALUES (${k.map((_, i) => `$${i + 1}`).join()})`,
      Object.values(row),
    );
  };
  const old = async () =>
    (
      await ds.query(
        `SELECT count(*)::int AS n, md5(string_agg(t::text, '|' ORDER BY t::text)) AS sum FROM "roadmap_opportunities" t`,
      )
    )[0];
  const inHub = () =>
    ds.query(
      `SELECT o."code", i."state", i."ownerUserId", i."title", m."landing", r."status", r."added"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         JOIN "product_hub_old_roadmap_imports" m ON m."ideaId" = i."id"
         JOIN "product_hub_old_roadmap_refreshes" r ON r."id" = m."lastRefreshId"
        WHERE o."code" = ANY($1) ORDER BY 1`,
      [CODES],
    );

  beforeAll(async () => {
    ds = await new DataSource({ type: 'postgres', url: URL }).initialize();
    [{ author }] = await ds.query(`SELECT min(id)::int AS author FROM users`);
    [{ goal }] = await ds.query(
      `SELECT min("name") AS goal FROM "roadmap_product_goals"`,
    );
    await clean();
    await add(HAND_SET, { stageOverride: 'released' });
    await add(STAGE, { stage: 'released' });
    await add(OPEN);
    await add(BUG, { type: 'bug', stage: 'released' });
    await add(UNNAMED, { stage: 'released' });
  }, 60_000);
  afterAll(async () => {
    if (!ds?.isInitialized) return;
    await clean();
    await ds.destroy();
  });

  it('brings only the named released ones in, once, and leaves the old rows as they were', async () => {
    const picks = [HAND_SET, STAGE, OPEN, BUG, 'OPP-99999999'];
    const before = await old();
    const seq = () =>
      ds.query(`SELECT "last_value" FROM "roadmap_opportunity_code_seq"`);
    const number = await seq();

    const dry = await copyOldReleased(ds, picks, false);
    expect(dry.copied.map((c) => c.code)).toEqual([HAND_SET, STAGE]);
    expect(dry.leftBehind).toEqual([
      { code: OPEN, why: 'not released' },
      { code: BUG, why: 'a bug' },
      { code: 'OPP-99999999', why: 'not on the old Roadmap' },
    ]);
    expect(await inHub()).toEqual([]);

    expect((await copyOldReleased(ds, picks, true)).copied).toHaveLength(2);
    const want = (code: string) => ({
      code,
      state: 'opportunity',
      ownerUserId: author,
      title: `[TEST] ${code}`,
      landing: 'opportunity',
      status: 'done',
      added: 2,
    });
    expect(await inHub()).toEqual([want(HAND_SET), want(STAGE)]);

    const again = await copyOldReleased(ds, picks, true);
    expect(again.copied).toEqual([]);
    expect(again.already).toEqual([HAND_SET, STAGE]);
    expect(await inHub()).toHaveLength(2);
    expect(await old()).toEqual(before);
    expect(await seq()).toEqual(number);
  });
});
