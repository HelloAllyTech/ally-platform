import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { OpenQuestion } from '../question-budget/question-budget.rules';
import { QuestionBudgetStore } from '../question-budget/question-budget.store';

/**
 * 12-30, against real Postgres: a day's questions. Rows it writes are deleted afterwards. Runs
 * only when `PRODUCT_HUB_TEST_DB` names a database migrated to the latest migration.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('the day’s questions, in Postgres (12-30)', () => {
  let ds: DataSource;
  let store: QuestionBudgetStore;
  let user: number;
  const DAY = '2001-02-03';
  const open: OpenQuestion[] = Array.from({ length: 8 }, (_, i) => ({
    kind: i % 2 ? 'draft' : 'card',
    id: `question-${i}`,
    rank: 2,
    since: null,
  }));
  const clean = () =>
    ds.query(
      `DELETE FROM "product_hub_asked_questions" WHERE "day" IN ('2001-02-03', '2001-02-04')`,
    );

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    store = new QuestionBudgetStore(ds);
    [{ id: user }] = await ds.query(
      `SELECT "id" FROM "users" ORDER BY "id" LIMIT 1`,
    );
  }, 60_000);
  beforeEach(clean);
  afterAll(async () => {
    await clean();
    await ds.destroy();
  });

  it('fills a day up to the limit, keeps it, and starts again the next day', async () => {
    const first = await store.fill(user, DAY, open, 3);
    expect([...first]).toEqual([
      'card:question-0',
      'draft:question-1',
      'card:question-2',
    ]);
    // The first three were answered: nothing takes their places today.
    expect(await store.fill(user, DAY, open.slice(3), 3)).toEqual(first);
    expect(
      (await store.fill(user, '2001-02-04', open.slice(3), 3)).has(
        'draft:question-3',
      ),
    ).toBe(true);
    // A number raised in the middle of the day counts from there.
    expect((await store.fill(user, DAY, open.slice(3), 5)).size).toBe(5);
  });

  it('never passes the limit when several pages ask at once', async () => {
    const all = await Promise.all(
      open.map((_, i) =>
        store.fill(user, DAY, [...open.slice(i), ...open.slice(0, i)], 3),
      ),
    );
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM "product_hub_asked_questions"
        WHERE "userId" = $1 AND "day" = $2`,
      [user, DAY],
    );
    expect(n).toBe(3);
    for (const day of all) expect(day).toEqual(all[0]);
  });

  it('keeps one taken back whatever the count, once', async () => {
    await store.fill(user, DAY, open, 2);
    await store.keep(user, DAY, open[7]);
    await store.keep(user, DAY, open[7]);
    expect((await store.fill(user, DAY, open, 2)).size).toBe(3);
  });

  it('reads who decides and the agent’s settings', async () => {
    const s = await store.settings();
    expect(Array.isArray(s.ownerIds)).toBe(true);
    expect(s.hubAgent).toBeDefined();
  });
});
