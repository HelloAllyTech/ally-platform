import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource, type QueryRunner } from 'typeorm';
import { OwnerDecisionStore } from '../owner-decisions/owner-decisions.store';
import { RankingStore } from '../ranking/ranking.store';

/** 12-28, against real Postgres: what is judged, by which decisions, and Not now. Rolled back. */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('The order of Decisions, in Postgres (12-28)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let user: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
  }, 60_000);
  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });
  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.startTransaction();
    [{ user }] = await q.query(`SELECT min(id)::int AS user FROM users`);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  const note = async () =>
    (
      await q.query(
        `INSERT INTO "product_hub_notes" ("body", "authorUserId", "source") VALUES ('words', $1, 'person') RETURNING "id"`,
        [user],
      )
    )[0].id as string;
  const run = async () =>
    (
      await q.query(
        `INSERT INTO "product_hub_generation_runs" ("trigger", "status") VALUES ('manual', 'finished') RETURNING "id"`,
      )
    )[0].id as string;
  const draft = async (state: string, title: string) => {
    const [d] = await q.query(
      `INSERT INTO "product_hub_generated_drafts" ("runId", "themeKey", "title", "summary", "state", "createdAt")
       VALUES ($1, $2, $3, 's', $4, now() - interval '2 days') RETURNING "id", "themeKey"`,
      [await run(), `k-${randomUUID()}`, title, state],
    );
    await q.query(
      `INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef", "noteId", "authorUserId")
       VALUES ($1, 'a', 'notes', 'note:a', $2, $3), ($1, 'b', 'web', 'web:b', NULL, NULL),
              ($1, 'c', 'codebase', 'codebase:c', NULL, NULL)`,
      [d.id, await note(), user],
    );
    return d as { id: string; themeKey: string };
  };
  const decision = async (draftId: string, status = 'waiting', over = '') =>
    (
      await q.query(
        `INSERT INTO "product_hub_owner_decisions" ("origin", "generatedDraftId", "submittedAt", "status", "feedback", "decidedAt")
         VALUES ('agent', $1, now(), $2, $3, now()) RETURNING "id"`,
        [draftId, status, over || null],
      )
    )[0].id as string;

  it('counts who and what stands behind a proposal, and a later note about the same thing', async () => {
    const store = new RankingStore(q as never);
    const decisions = new OwnerDecisionStore(q as never);
    const d = await draft('with_owner', 'Order me');
    const id = await decision(d.id);
    const mine = async () =>
      (await store.waiting()).find((r) => r.draftId === d.id)!;
    expect(await mine()).toMatchObject({ people: 1, sources: 1, rank: null });
    expect(await decisions.one(id)).toMatchObject({
      newNotes: 0,
      supportedAt: null,
    });
    await q.query(
      `INSERT INTO "product_hub_note_topics" ("runId", "noteId", "themeKey", "title", "outcome")
       VALUES ($1, $2, $3, 'Order me', 'other')`,
      [await run(), await note(), d.themeKey],
    );
    // The same person again: another note, not another person.
    expect((await mine()).people).toBe(1);
    const now = await decisions.one(id);
    expect(now!.newNotes).toBe(1);
    expect(now!.supportedAt).not.toBeNull();

    const rank = {
      score: 71.5,
      basis: 'b',
      people: 1,
      sources: 1,
      lane: null,
      like: null,
    };
    await store.save(await mine(), rank);
    expect((await decisions.one(id))!.rank).toEqual(rank);
  });

  it('learns from decisions newest first, never from one made while testing', async () => {
    const store = new RankingStore(q as never);
    await decision(
      (await draft('rejected', 'Real one')).id,
      'rejected',
      'Not a priority.',
    );
    await decision(
      (await draft('rejected', 'Tried it')).id,
      'rejected',
      '[TEST] no',
    );
    const past = await store.past();
    expect(past.find((p) => p.title === 'Real one')).toMatchObject({
      accepted: false,
      reason: 'Not a priority.',
    });
    expect(past.some((p) => p.title === 'Tried it')).toBe(false);
  });

  it('puts off only what still waits, and brings it back', async () => {
    const decisions = new OwnerDecisionStore(q as never);
    const id = await decision((await draft('with_owner', 'Later')).id);
    expect(await decisions.setNotNow(id, user, true)).toBe(true);
    expect((await decisions.one(id))!.notNowAt).not.toBeNull();
    expect(await decisions.setNotNow(id, user, false)).toBe(true);
    expect((await decisions.one(id))!.notNowAt).toBeNull();
    const done = await decision(
      (await draft('rejected', 'Done')).id,
      'rejected',
      'No.',
    );
    expect(await decisions.setNotNow(done, user, true)).toBe(false);
  });
});
