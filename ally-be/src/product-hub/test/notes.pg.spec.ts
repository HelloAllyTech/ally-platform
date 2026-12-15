import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { NotesStore } from '../notes/notes.store';

/**
 * Notes (12-15) against real Postgres: the store's raw SQL (column names, the (createdAt, id)
 * cursor, the CHECKs), which a mocked spec cannot catch.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * schema (with at least one user), and is skipped otherwise (as in CI). Every test runs inside one
 * transaction that is rolled back, so it leaves the database exactly as it found it.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Notes, in Postgres (12-15)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let store: NotesStore;
  let author: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ author }] = await ds.query(`SELECT min(id)::int AS author FROM users`);
  }, 60_000);

  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });

  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.connect();
    await q.startTransaction();
    store = new NotesStore({
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
    } as unknown as DataSource);
  });

  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  /** A start time after every real note, so only this test's rows are read. */
  const fresh = async () => {
    const [{ at }] = await q.query(
      `SELECT (coalesce(max("createdAt"), now()) + interval '1 hour') AS at FROM "product_hub_notes"`,
    );
    return new Date(at);
  };

  const post = (body: string, at: Date) =>
    q.query(
      `INSERT INTO "product_hub_notes" ("authorUserId", "body", "createdAt")
       VALUES ($1, $2, $3) RETURNING "id"`,
      [author, body, at],
    );

  it('saves a person’s note with its defaults, and withdraw only stamps withdrawnAt', async () => {
    const note = await store.insert({
      source: 'person',
      authorUserId: author,
      body: 'Learners skip the debrief',
      input: 'spoken',
    });
    expect(note).toMatchObject({
      source: 'person',
      authorUserId: author,
      body: 'Learners skip the debrief',
      input: 'spoken',
      withdrawnAt: null,
    });
    expect((await store.mine(author, 50)).map((n) => n.id)).toContain(note.id);
    expect(await store.withdraw(note.id, author, new Date())).toBe(true);
    expect(await store.withdraw(note.id, author, new Date())).toBe(false);
    const after = await store.note(note.id);
    expect(after?.body).toBe('Learners skip the debrief');
    expect(after?.withdrawnAt).toBeInstanceOf(Date);
  });

  it('pages the batch oldest first by (createdAt, id), same-millisecond notes included once', async () => {
    const at = await fresh();
    const later = new Date(+at + 1);
    const ids: string[] = [];
    for (const body of ['a', 'b', 'c']) ids.push((await post(body, at))[0].id);
    ids.sort();
    const [{ id: last }] = await post('d', later);
    const [{ id: gone }] = await post('withdrawn', later);
    await q.query(
      `UPDATE "product_hub_notes" SET "withdrawnAt" = now() WHERE "id" = $1`,
      [gone],
    );

    const first = await store.batch({ at }, 2);
    expect(first.map((n) => n.id)).toEqual(ids.slice(0, 2));
    const tail = first[first.length - 1];
    const second = await store.batch({ at: tail.createdAt, id: tail.id }, 2);
    expect(second.map((n) => n.id)).toEqual([ids[2], last]);
    // The cursor read back into JavaScript matches the stored millisecond exactly.
    expect(+second[0].createdAt).toBe(+at);
    const end = second[second.length - 1];
    expect(await store.batch({ at: end.createdAt, id: end.id }, 2)).toEqual([]);
  });

  it('takes a PM Agent note without an author, and refuses a person’s note without one', async () => {
    const agent = await store.insert({
      source: 'pm_agent',
      authorUserId: null,
      body: 'Three sites drop off at the debrief step',
      input: 'typed',
    });
    expect(agent).toMatchObject({
      source: 'pm_agent',
      authorUserId: null,
      authorName: null,
    });
    await q.query('SAVEPOINT s');
    await expect(
      store.insert({
        source: 'person',
        authorUserId: null,
        body: 'x',
        input: 'typed',
      }),
    ).rejects.toThrow(/CHK_product_hub_notes_person_author/);
    await q.query('ROLLBACK TO SAVEPOINT s');
  });
});
