import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { GeneratorStore } from '../generator/generator.store';
import { NotesStore } from '../notes/notes.store';
import { PlanImportStore } from '../plans/plan-import.store';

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

  /** A start time after every real note and finished interview, so only this test's rows are read. */
  const fresh = async () => {
    const [{ at }] = await q.query(
      `SELECT (greatest(now(), (SELECT max("createdAt") FROM "product_hub_notes"),
                (SELECT max("submittedAt") FROM "product_hub_owner_decisions")) + interval '1 hour') AS at`,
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

  it('reads the feed newest first: people’s notes and finished interviews, paged by (at, id)', async () => {
    const at = await fresh();
    const [{ id: a }] = await post('a', at);
    const [{ id: b }] = await post('b', at);
    const [{ id: gone }] = await post('withdrawn', at);
    await store.withdraw(gone, author, new Date());
    await store.insert({
      source: 'pm_agent',
      authorUserId: null,
      body: 'A finding',
      input: 'typed',
    });
    const idea = async (state: string) =>
      (
        await q.query(
          `INSERT INTO "product_hub_ideas" ("kind", "status", "words", "source", "title", "ownerUserId", "state")
           VALUES ('idea', 'new', $1::text, 'spoken', 't', $2, $1::varchar) RETURNING "id"`,
          [state, author],
        )
      )[0].id as string;
    const send = (id: string, round: number, when: Date) =>
      q.query(
        `INSERT INTO "product_hub_owner_decisions" ("ideaId", "round", "submittedBy", "submittedAt", "status")
         VALUES ($1, $2, $3, $4, 'rejected')`,
        [id, round, author, when],
      );
    const sent = await idea('in_interview');
    const closed = await idea('closed');
    await idea('opportunity'); // never sent: not a finished interview
    // Sent twice: one row, at the first send. Microseconds must not break the cursor.
    await send(sent, 1, new Date(+at + 1000));
    await q.query(
      `UPDATE "product_hub_owner_decisions" SET "submittedAt" = "submittedAt" + interval '7 microseconds' WHERE "ideaId" = $1`,
      [sent],
    );
    await send(sent, 2, new Date(+at + 5000));
    await send(closed, 1, new Date(+at + 1000));

    const first = await store.feed({ authorUserId: author, limit: 2 });
    const notes = [a, b].sort().reverse();
    expect(first.map((r) => [r.kind, r.id])).toEqual([
      ['interview', sent],
      ['note', notes[0]],
    ]);
    expect(first[0]).toMatchObject({ body: 'in_interview', input: 'spoken' });
    const after = async (r: { at: Date; id: string }) =>
      store.feed({ before: { at: r.at, id: r.id }, limit: 1 });
    expect((await after(first[0]))[0].id).toBe(notes[0]);
    expect((await after(first[1]))[0].id).toBe(notes[1]);

    const all = await store.feed({ limit: 10_000 });
    const people = await store.feedPeople();
    expect(people.reduce((n, p) => n + p.count, 0)).toBe(all.length);
    expect(people.find((p) => p.userId === author)?.count).toBe(
      all.filter((r) => r.authorUserId === author).length,
    );
  });

  it('searches, filters, sorts and counts the whole feed (12-28)', async () => {
    const at = await fresh();
    const [{ id: a }] = await post('zq 50% off_printed', at);
    const [{ id: b }] = await post('zq other', new Date(+at + 1000));
    await q.query(
      `UPDATE "product_hub_notes" SET "writtenAt" = '2020-01-01', "oldRoadmapCode" = 'OPP-ZQ01' WHERE "id" = $1`,
      [b],
    );
    const ids = async (f: Partial<Parameters<NotesStore['feed']>[0]>) =>
      (await store.feed({ limit: 10, ...f })).map((r) => r.id);
    expect(await ids({ search: 'ZQ' })).toEqual([a, b]);
    expect(await ids({ search: 'zq', sort: 'oldest' })).toEqual([b, a]);
    expect(await ids({ search: 'zq', sort: 'author' })).toEqual([a, b]);
    expect(await ids({ search: 'zq', offset: 1 })).toEqual([b]);
    expect(await ids({ search: '0% off_' })).toEqual([a]);
    expect(await ids({ search: 'opp-zq01', oldRoadmap: true })).toEqual([b]);
    expect(await store.feedCounts({ search: 'zq' })).toMatchObject({
      matching: 2,
    });
    expect(
      (await store.feedCounts({ search: 'zq', oldRoadmap: true })).matching,
    ).toBe(1);
    expect((await store.feedCounts({})).oldRoadmap).toBeGreaterThan(0);
    expect((await store.mine(author, 500)).map((r) => r.id)).not.toContain(b);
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

  it('copies a saved plan in once as its author’s note (12-23), found by email in any case', async () => {
    const plans = new PlanImportStore({
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
    } as unknown as DataSource);
    const [{ email }] = await q.query(
      `SELECT "email" FROM "users" WHERE "id" = $1`,
      [author],
    );
    expect(await plans.usersByEmail(String(email).toUpperCase())).toContain(
      author,
    );
    expect(await plans.usersByEmail('nobody@nowhere.invalid')).toEqual([]);

    const ref = `plan:plans/pg-spec-${Date.now()}.md`;
    const row = {
      authorUserId: author,
      body: 'A plan\n\nIts summary',
      sourceRef: ref,
    };
    expect(await plans.imported([ref])).toEqual(new Set());
    expect(await plans.insert(row)).toBe(true);
    // The same file again (another tick, another instance): nothing is written.
    expect(await plans.insert(row)).toBe(false);
    expect(await plans.imported([ref, 'plan:plans/other.md'])).toEqual(
      new Set([ref]),
    );
    const [mine] = await store.mine(author, 1);
    expect(mine).toMatchObject({
      source: 'person',
      authorUserId: author,
      input: 'plan',
      sourceRef: ref,
      body: 'A plan\n\nIts summary',
    });
    // It is a person's note in the feed and in the batch read, and its author can withdraw it.
    expect((await store.feed({ limit: 5 })).map((r) => r.id)).toContain(
      mine.id,
    );
    expect(await store.withdraw(mine.id, author, new Date())).toBe(true);
    // Withdrawn, it is still never copied in a second time.
    expect(await plans.insert(row)).toBe(false);

    // 12-25: a plan left out is told once, in the same words.
    const text = `[TEST] plan left out ${Date.now()}`;
    expect(await plans.tellLeftOut(author, text)).toBe(true);
    expect(await plans.tellLeftOut(author, text)).toBe(false);
    expect(await plans.ownerIds()).toBeInstanceOf(Array);
  });

  it('reads a note’s topics and drafts: who else was grouped, and never a withdrawn note (12-24)', async () => {
    const at = await fresh();
    const [a, b, gone] = [
      (await post('a', at))[0].id,
      (await post('b', at))[0].id,
      (await post('gone', at))[0].id,
    ];
    const [{ id: runId }] = await q.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status") VALUES ('manual', 'finished') RETURNING "id"`,
    );
    const gen = new GeneratorStore({} as never);
    await gen.insertNoteTopics(q.manager, runId, [
      {
        themeKey: 'offline',
        title: 'Working offline',
        outcome: 'evidence',
        needNotes: 1,
        needSignals: 0,
        noteIds: [a, b, gone, '00000000-0000-4000-8000-00000000dead'],
      },
    ]);
    await q.query(
      `UPDATE "product_hub_notes" SET "withdrawnAt" = now() WHERE "id" = $1`,
      [gone],
    );
    const [t] = await store.topicsOf([a]);
    expect(t).toMatchObject({
      noteId: a,
      title: 'Working offline',
      outcome: 'evidence',
      needNotes: 1,
      needSignals: 0,
    });
    expect(t.at).toBeInstanceOf(Date);
    expect(t.others.map((o) => o.id)).toEqual([b]);
    expect(t.reason).toBeNull();
    // 12-25: why the run left it out comes from its report.
    await q.query(
      `UPDATE "product_hub_generation_runs" SET "report" = $2::jsonb WHERE "id" = $1`,
      [
        runId,
        JSON.stringify({
          dropped: [
            { themeKey: 'other', reason: 'no claims' },
            { themeKey: 'offline', reason: 'matches a non-goal (nongoal-3)' },
          ],
        }),
      ],
    );
    expect((await store.topicsOf([a]))[0].reason).toMatch(/non-goal/);

    const [{ id: draftId }] = await q.query(
      `INSERT INTO "product_hub_generated_drafts" ("runId", "themeKey", "title", "summary", "state")
       VALUES ($1, 'offline', 'Work offline', 's', 'rejected') RETURNING "id"`,
      [runId],
    );
    for (const [ref, noteId] of [
      ['s1', a],
      ['s2', b],
    ])
      await q.query(
        `INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef", "noteId")
         VALUES ($1, $2, 'notes', 'note:' || $3::text, $3::uuid)`,
        [draftId, ref, noteId],
      );
    await q.query(
      `INSERT INTO "product_hub_owner_decisions"
         ("origin", "generatedDraftId", "round", "status", "decidedBy", "decidedAt", "feedback")
       VALUES ('agent', $1, 1, 'rejected', $2, now(), 'Not now')`,
      [draftId, author],
    );
    const drafts = await store.draftsOf([a]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      draftId,
      state: 'rejected',
      sources: 2,
      feedback: 'Not now',
      code: null,
    });
    expect(drafts[0].decidedAt).toBeInstanceOf(Date);
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "state" = 'dropped', "dropReason" = 'no claims' WHERE "id" = $1`,
      [draftId],
    );
    expect((await store.draftsOf([a]))[0].dropReason).toBe('no claims');
    // 12-25: the answer that ended an idea, and the item it is the same as.
    const [{ code }] = await q.query(
      `WITH i AS (
         INSERT INTO "product_hub_ideas" ("kind", "status", "words", "source", "title", "ownerUserId", "state")
         VALUES ('idea', 'new', 'w', 'typed', '[TEST] voice notes', $1, 'opportunity') RETURNING "id")
       INSERT INTO "product_hub_opportunities" ("ideaId", "code")
       SELECT "id", 'OPP-99901' FROM i RETURNING "code"`,
      [author],
    );
    const answer = { name: 'Asha', text: 'Same as that one' };
    await q.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'lapsed', "dropReason" = 'stopped:same_as:q2:' || $2::text,
              "waiting" = '{"kind":"evidence","missing":"m"}',
              "questions" = $3::jsonb WHERE "id" = $1`,
      [draftId, code, JSON.stringify([{ id: 'q1' }, { id: 'q2', answer }])],
    );
    expect(await store.draftsOf([a])).toEqual([
      expect.objectContaining({
        waiting: { kind: 'evidence', missing: 'm' },
        stopAnswer: answer,
        sameAsTitle: '[TEST] voice notes',
      }),
    ]);
    expect(await store.topicsOf([])).toEqual([]);
    expect((await store.hubSettings()).ownerIds).toBeInstanceOf(Array);
  });
});
