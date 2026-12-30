import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource, type QueryRunner } from 'typeorm';
import { DecisionCardStore } from '../decision-cards/decision-cards.store';
import { releaseCard } from '../outcomes/release-ask.rules';
import { ReleaseAskStore } from '../outcomes/release-ask.store';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-30: "Is it live?" in Postgres. Every test is rolled back. */
describePg('"Is it live?", in Postgres (12-30)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let store: ReleaseAskStore;
  let cards: DecisionCardStore;
  let users: number[];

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
    const db = {
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
    } as unknown as DataSource;
    store = new ReleaseAskStore(db);
    cards = new DecisionCardStore(db);
    users = (
      await q.query(`SELECT "id"::int AS "id" FROM users ORDER BY 1 LIMIT 2`)
    ).map((u: { id: number }) => u.id);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  const prd = async (over: { leader?: number | null; old?: boolean } = {}) => {
    const code = `OPP-${Math.floor(Math.random() * 1e9)}`;
    const [idea] = await q.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "state", "words", "source", "title", "ownerUserId", "oldRoadmapCode")
       VALUES ('idea', 'new', 'opportunity', $1, 'typed', '[TEST] live', $2, $3) RETURNING "id"`,
      [randomUUID(), users[0], over.old ? code : null],
    );
    const [o] = await q.query(
      `INSERT INTO "product_hub_opportunities" ("ideaId", "code", "becameAt", "leaderUserId")
       VALUES ($1, $2, now(), $3) RETURNING "id"`,
      [idea.id, code, over.leader === undefined ? users[0] : over.leader],
    );
    return { id: o.id as string, code };
  };
  const one = async (id: string) =>
    (await store.building()).find((f) => f.id === id);

  it('reads what is being built, and how it was last asked', async () => {
    const { id, code } = await prd();
    const first = (await one(id))!;
    expect(first).toMatchObject({ code, asked: 0, lastStatus: null });
    expect(await store.code(id)).toBe(code);
    const { row } = await cards.insert(releaseCard(first, []));
    expect(await one(id)).toMatchObject({ asked: 1, lastStatus: 'open' });
    await cards.answer(row.id, users[0], { optionKey: 'not_live' } as never);
    const second = (await one(id))!;
    expect(second).toMatchObject({
      asked: 1,
      lastStatus: 'answered',
      lastAnswer: 'not_live',
      lastAnsweredAt: expect.any(Date),
    });
    await cards.insert(releaseCard(second, []));
    expect(await one(id)).toMatchObject({ asked: 2, lastStatus: 'open' });
  });

  it('leaves out one with nobody leading it, and one from the old Roadmap', async () => {
    expect(await one((await prd({ leader: null })).id)).toBeUndefined();
    expect(await one((await prd({ old: true })).id)).toBeUndefined();
  });

  it('finds the cards to take back: released, or led by someone else', async () => {
    const refs = async () => await store.stale();
    const a = await prd();
    const b = await prd();
    for (const x of [a, b])
      await cards.insert(releaseCard((await one(x.id))!, []));
    expect(await refs()).toEqual(
      expect.not.arrayContaining([`${a.id}:1`, `${b.id}:1`]),
    );
    await q.query(
      `UPDATE "product_hub_opportunities" SET "releasedAt" = now() WHERE "id" = $1`,
      [a.id],
    );
    await q.query(
      `UPDATE "product_hub_opportunities" SET "leaderUserId" = $2 WHERE "id" = $1`,
      [b.id, users[1]],
    );
    expect(await refs()).toEqual(
      expect.arrayContaining([`${a.id}:1`, `${b.id}:1`]),
    );
    expect(await one(a.id)).toBeUndefined();
  });
});
