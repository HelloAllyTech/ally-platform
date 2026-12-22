import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { LearningStore } from '../generator/learning.store';

/**
 * Piece 10, against real Postgres: the learning store's raw SQL (camelCase columns, the kind and
 * status CHECKs, the decided and accepted reads). Rows it writes are deleted afterwards. Runs only
 * when `PRODUCT_HUB_TEST_DB` names a database migrated to the latest migration; skipped in CI.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Hub agent learning store, in Postgres (piece 10)', () => {
  let ds: DataSource;
  let store: LearningStore;
  let user: number;
  let runId: string;
  const proposals: string[] = [];

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    store = new LearningStore(ds);
    [{ id: runId }] = await ds.query(
      `INSERT INTO "product_hub_generation_runs"
         ("trigger", "status", "capUsd", "maxDrafts", "inputCounts", "inputRefs", "settings", "finishedAt")
       VALUES ('manual', 'finished', 0, 0, '{}', '{}', '{}', now()) RETURNING "id"`,
    );
    const draft = async (themeKey: string, state: string, extra: string) =>
      (
        await ds.query(
          `INSERT INTO "product_hub_generated_drafts"
             ("runId", "themeKey", "title", "summary", "state", "bucket", "laneId", "card",
              "reaction", "reactionReason", "reactedAt", "decidedAt")
           VALUES ($1, $2, $3, '', $4, 'emerging', ${extra}) RETURNING "id"`,
          [runId, themeKey, `[TEST] ${themeKey}`, state],
        )
      )[0].id;
    const a = await draft(
      'pg-learn-a',
      'accepted',
      `'lane-x', '{}', 'up', NULL, now(), now()`,
    );
    await draft(
      'pg-learn-b',
      'declined',
      `NULL, '{}', 'down', 'off_strategy', now(), now()`,
    );
    await ds.query(
      `INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef")
       VALUES ($1, 's1', 'web', 'web:https://a'), ($1, 's2', 'bug_hunter', 'bug_finding:x')`,
      [a],
    );
  }, 60_000);

  afterAll(async () => {
    if (proposals.length)
      await ds.query(
        `DELETE FROM "product_hub_agent_proposals" WHERE "id" = ANY($1)`,
        [proposals],
      );
    if (runId)
      await ds.query(
        `DELETE FROM "product_hub_generation_runs" WHERE "id" = $1`,
        [runId],
      );
    if (ds?.isInitialized) await ds.destroy();
  });

  it('reads decided candidates and drafts, liked or not, with their sources', async () => {
    const since = new Date(Date.now() - 60_000);
    const mine = (await store.decided(since)).filter((x) =>
      x.themeKey.startsWith('pg-learn'),
    );
    expect(mine).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          themeKey: 'pg-learn-a',
          liked: true,
          signalCount: 2,
          sources: ['bug_hunter', 'web'],
        }),
        expect.objectContaining({
          themeKey: 'pg-learn-b',
          liked: false,
          reason: 'off_strategy',
        }),
      ]),
    );
    expect(await store.decisionsSince(since)).toBeGreaterThanOrEqual(2);
    expect(
      (await store.accepted()).find((x) => x.themeKey === 'pg-learn-a'),
    ).toMatchObject({
      bucket: 'emerging',
      sources: ['bug_hunter', 'web'],
    });
    expect((await store.acceptedLaneIds(since)).has('lane-x')).toBe(true);
    expect(await store.firstCandidatesAt()).toBeInstanceOf(Date);
  });

  it('writes proposals, lists the open ones, and moves each on once', async () => {
    const id = await store.insert({
      kind: 'strategy',
      subject: 'pg-learn-a',
      payload: { accepts: 3 },
    });
    proposals.push(id);
    const marker = await store.insert({
      kind: 'learning',
      subject: 'monthly',
      payload: {},
      status: 'applied',
    });
    proposals.push(marker);
    expect((await store.lastOf('strategy', 'pg-learn-a'))!.id).toBe(id);
    expect((await store.open(new Date())).map((p) => p.id)).toContain(id);
    expect((await store.open(new Date())).map((p) => p.id)).not.toContain(
      marker,
    );
    const later = new Date(Date.now() + 86_400_000);
    expect(
      await store.decide(id, ['proposed'], 'not_yet', user, {
        askAgainAt: later,
      }),
    ).toMatchObject({ status: 'not_yet', decidedBy: user });
    expect((await store.open(new Date())).map((p) => p.id)).not.toContain(id);
    expect(
      (await store.open(new Date(later.getTime() + 1000))).map((p) => p.id),
    ).toContain(id);
    expect(await store.decide(id, ['proposed'], 'dismissed', user)).toBeNull();
    expect(
      await store.decide(id, ['not_yet'], 'made_bet', user, {
        strategyCardId: 'card-1',
      }),
    ).toMatchObject({ status: 'made_bet', strategyCardId: 'card-1' });
  });
});
