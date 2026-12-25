import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { BugQuestionStore } from '../bug-questions/bug-questions.store';
import { DecisionCardStore } from '../decision-cards/decision-cards.store';
import { bugCard } from '../bug-questions/bug-questions.rules';
import { GeneratorStore } from '../generator/generator.store';
import { NotesStore } from '../notes/notes.store';

/**
 * "Looks like a bug" (12-25) against real Postgres: the store's raw SQL. Runs only when
 * `PRODUCT_HUB_TEST_DB` is a connection URL to a migrated database; every test is rolled back.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Bug questions, in Postgres (12-25)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let db: DataSource;
  let store: BugQuestionStore;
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
    const query = (sql: string, params?: unknown[]) => q.query(sql, params);
    db = {
      query,
      transaction: (fn: (m: unknown) => unknown) => fn({ query }),
    } as unknown as DataSource;
    store = new BugQuestionStore(db);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  const post = async (body: string, minutes: number): Promise<string> =>
    (
      await q.query(
        `INSERT INTO "product_hub_notes" ("authorUserId", "body", "createdAt")
         VALUES ($1, $2, now() + make_interval(mins => $3)) RETURNING "id"`,
        [author, body, minutes],
      )
    )[0].id;

  it('asks about a group, moves it on, and settles it once', async () => {
    const b = await post('second', 2);
    const a = await post('first', 1);
    expect((await store.notes([b, a])).map((n) => n.body)).toEqual([
      'first',
      'second',
    ]);
    const row = await store.create({
      title: 'Export fails',
      noteIds: [a],
      askedUserId: author,
    });
    expect(row).toMatchObject({ status: 'open', askedUserId: author });
    expect(row.askedAt).toBeInstanceOf(Date);
    await store.addNotes(row.id, [a, b]);
    expect((await store.notesOf(row.id)).map((n) => n.id)).toEqual([a, b]);
    expect(await store.links([a])).toEqual([
      { noteId: a, questionId: row.id, status: 'open', reportDone: false },
    ]);

    const cards = new DecisionCardStore(db);
    await cards.insert(bugCard(row.id, await store.notesOf(row.id), author));
    expect(await store.openCardRefs(row.id)).toEqual([`${row.id}:${author}`]);

    const now = new Date();
    await store.toOwners(row.id, now);
    const mine = (await store.open()).find((x) => x.id === row.id);
    expect(mine).toMatchObject({ askedUserId: null });

    expect(await store.settle(row.id, 'reported', author, now)).toMatchObject({
      status: 'reported',
      answeredBy: author,
    });
    expect(await store.settle(row.id, 'not_bug', author, now)).toBeNull();
    const later = new Date(now.getTime() + 1000);
    expect((await store.unfiled(later)).map((x) => x.id)).toContain(row.id);
    await store.reopen(row.id);
    await store.settle(row.id, 'reported', author, now);
    const [{ id: report }] = await q.query(`SELECT gen_random_uuid() AS "id"`);
    await store.setReport(row.id, { id: report, code: 'OPP-1' });
    expect((await store.unfiled(later)).map((x) => x.id)).not.toContain(row.id);
    // A filed report is never taken back.
    await store.reopen(row.id);

    const [seen] = await new NotesStore(db).bugsOf([b]);
    expect(seen).toMatchObject({
      noteId: b,
      status: 'reported',
      reportId: report,
      reportCode: 'OPP-1',
    });
    expect(seen.answeredByName).toBeTruthy();
    expect(typeof (await store.reminderWorkingDays())).toBe('number');
    const [{ tenant }] = await q.query(
      `SELECT "tenant_id" AS "tenant" FROM "users" WHERE "id" = $1`,
      [author],
    );
    expect(await store.tenantOf(author)).toBe(tenant);
  });

  it('knows when what was reported is done', async () => {
    const a = await post('first', 1);
    const [r] = await q.query(
      `SELECT "id", "stage" FROM "roadmap_opportunities" LIMIT 1`,
    );
    if (!r) return;
    const row = await store.create({
      title: 't',
      noteIds: [a],
      askedUserId: null,
    });
    await store.settle(row.id, 'reported', author, new Date());
    await store.setReport(row.id, { id: r.id, code: null });
    for (const [stage, done] of [
      ['new', false],
      ['released', true],
    ]) {
      await q.query(
        `UPDATE "roadmap_opportunities" SET "stage" = $2 WHERE "id" = $1`,
        [r.id, stage],
      );
      expect((await store.links([a]))[0].reportDone).toBe(done);
    }
  });

  it('knows which notes were reported or are in a live proposal', async () => {
    const [free, asked, reported, waiting, dropped] = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((w, i) => post(w, i)),
    );
    const ask = (id: string) =>
      store.create({ title: 't', noteIds: [id], askedUserId: null });
    await ask(asked);
    await store.settle(
      (await ask(reported)).id,
      'reported',
      author,
      new Date(),
    );
    const [run] = await q.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status")
       VALUES ('manual', 'finished') RETURNING "id"`,
    );
    for (const [note, state] of [
      [waiting, 'candidate'],
      [dropped, 'dropped'],
    ])
      await q.query(
        `WITH d AS (
           INSERT INTO "product_hub_generated_drafts" ("runId", "themeKey", "title", "summary", "state")
           VALUES ($1, $3::text, 't', 's', $3) RETURNING "id")
         INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef", "noteId")
         SELECT "id", 'note:x', 'notes', 'note:x', $2 FROM d`,
        [run.id, note, state],
      );
    const taken = await store.takenUp([
      free,
      asked,
      reported,
      waiting,
      dropped,
    ]);
    expect(taken.sort()).toEqual([reported, waiting].sort());
  });

  it('frees the notes of a withdrawn question', async () => {
    const a = await post('first', 1);
    const row = await store.create({
      title: 't',
      noteIds: [a],
      askedUserId: null,
    });
    await store.withdraw(row.id);
    expect(await store.links([a])).toEqual([]);
  });

  it('counts a note said not to be a bug as something new to read', async () => {
    const gen = new GeneratorStore(db);
    const a = await post('old', -60 * 24);
    await q.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "startedAt")
       VALUES ('manual', 'finished', now() + interval '1 day')`,
    );
    const since = new Date(Date.now() - 86_400_000 * 30);
    expect(await gen.hasNewNotes(since)).toBe(false);
    const row = await store.create({
      title: 't',
      noteIds: [a],
      askedUserId: null,
    });
    const answered = new Date(Date.now() + 2 * 86_400_000);
    await store.settle(row.id, 'not_bug', author, answered);
    expect(await gen.hasNewNotes(since)).toBe(true);
  });
});
