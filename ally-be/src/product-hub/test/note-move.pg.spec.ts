import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { NoteMoveStore } from '../notes/note-move.store';
import { buildingIdeas } from '../old-roadmap/old-ideas.import';
import { NotesStore } from '../notes/notes.store';

/**
 * 12-28, against real Postgres (`PRODUCT_HUB_TEST_DB`, skipped without it): Move to Roadmap makes
 * one Opportunity under the old number, once, and leaves the old Roadmap's item as it was.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;
const CODE = 'OPP-99999911';
const CONSUMER = 'OPP-99999912';

describePg('moving an old idea to the Roadmap (real Postgres)', () => {
  let ds: DataSource;
  let user: number;
  let noteId: string;
  let store: NoteMoveStore;

  const clean = async () => {
    await ds.query(
      `DELETE FROM "product_hub_notes" WHERE "oldRoadmapCode" = $1`,
      [CODE],
    );
    const ideas = await ds.query(
      `SELECT "ideaId" AS id FROM "product_hub_opportunities" WHERE "code" = $1`,
      [CODE],
    );
    const ids = ideas.map((i: { id: string }) => i.id);
    await ds.query(
      `DELETE FROM "product_hub_opportunities" WHERE "code" = $1`,
      [CODE],
    );
    await ds.query(
      `DELETE FROM "product_hub_ideas" WHERE "id" = ANY($1::uuid[])`,
      [ids],
    );
    await ds.query(
      `DELETE FROM "roadmap_opportunities" WHERE "code" = ANY($1)`,
      [[CODE, CONSUMER]],
    );
  };
  const old = async () =>
    (
      await ds.query(
        `SELECT t::text AS row FROM "roadmap_opportunities" t WHERE "code" = $1`,
        [CODE],
      )
    )[0].row;

  const seed = async () => {
    const [{ goal }] = await ds.query(
      `SELECT min("name") AS goal FROM "roadmap_product_goals"`,
    );
    for (const [code, source] of [
      [CODE, 'staff'],
      [CONSUMER, 'consumer'],
    ])
      await ds.query(
        `INSERT INTO "roadmap_opportunities"
           ("code", "description", "type", "stage", "source", "productGoal", "prd", "createdBy", "updatedBy")
         VALUES ($1, E'[TEST] Printed reports\\nOne page a month', 'idea', 'new', $2, $3,
                 E'## Problem\\nTwo sites print them by hand.', $4, $4)`,
        [code, source, goal, user],
      );
    [{ id: noteId }] = await ds.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "oldRoadmapCode")
       VALUES ('person', $1, '[TEST] Printed reports', 'typed', $2) RETURNING "id"`,
      [user, CODE],
    );
  };

  beforeAll(async () => {
    ds = await new DataSource({ type: 'postgres', url: URL }).initialize();
    store = new NoteMoveStore(ds);
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    await clean();
    await seed();
  }, 60_000);
  afterAll(async () => {
    if (!ds?.isInitialized) return;
    await clean();
    await ds.destroy();
  });

  it("never opens an app user's own report", async () => {
    expect(await store.item(CONSUMER)).toBeNull();
    expect(await store.item('OPP-0')).toBeNull();
  });

  it('makes it once, with its number, PRD and leader, however many press at once', async () => {
    const before = await old();
    const item = (await store.item(CODE))!;
    expect(item.title).toBe('[TEST] Printed reports');
    const input = { noteId, item, by: user, leaderUserId: user };
    const made = await Promise.all([store.move(input), store.move(input)]);
    expect(made.filter(Boolean)).toHaveLength(1);

    const [opp] = await ds.query(
      `SELECT o."code", o."leaderUserId", o."stageOverride", i."oldRoadmapCode", i."words", v."body"::text AS prd
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         LEFT JOIN "product_hub_prd_versions" v ON v."ideaId" = i."id"
        WHERE o."code" = $1`,
      [CODE],
    );
    expect(opp).toMatchObject({
      leaderUserId: user,
      stageOverride: 'accepted',
      oldRoadmapCode: null,
    });
    expect(opp.words).toContain('One page a month');
    expect(opp.prd).toContain('Two sites print them by hand.');

    const [move] = await new NotesStore(ds).movesOf([noteId]);
    expect(move).toMatchObject({ code: CODE, stageOverride: 'accepted' });
    expect(await old()).toBe(before);
    // Already there: one being built is not made twice either.
    expect(await store.move({ ...input, noteId: null })).toBeNull();
  });

  it('brings one being built straight to Building, without a note', async () => {
    await clean();
    await seed();
    expect(await buildingIdeas(ds)).not.toContain(CODE);
    await ds.query(
      `UPDATE "roadmap_opportunities" SET "stageOverride" = 'building' WHERE "code" = $1`,
      [CODE],
    );
    expect(await buildingIdeas(ds)).toContain(CODE);
    const item = (await store.item(CODE))!;
    const made = await store.move({
      noteId: null,
      item,
      by: user,
      leaderUserId: user,
    });
    const [opp] = await ds.query(
      `SELECT "stageOverride", "leaderUserId" FROM "product_hub_opportunities" WHERE "id" = $1`,
      [made!.opportunityId],
    );
    expect(opp).toEqual({ stageOverride: 'building', leaderUserId: user });
  });
});
