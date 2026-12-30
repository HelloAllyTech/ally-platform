import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { CaptureStore, DELETE_CASCADE_TABLES } from '../capture/capture.store';

/**
 * Chunk 10i, against real Postgres: deleting an idea removes every Hub row hanging off it, leaves
 * other ideas' rows alone and changes no old Roadmap row.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * schema (with at least one user, one piece, its current criteria set and a matrix version), and
 * is skipped otherwise (as in CI). Every test runs inside one transaction that is rolled back, so
 * it leaves the database exactly as it found it.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** Every table and sequence that belongs to the old Roadmap. */
const OLD = '^roadmap_';

async function snapshot(q: QueryRunner) {
  const tables: { table_name: string }[] = await q.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name ~ $1
      ORDER BY table_name`,
    [OLD],
  );
  const out: Record<string, { rows: number; md5: string }> = {};
  for (const { table_name } of tables) {
    const [r] = await q.query(
      `SELECT count(*)::int AS rows,
              md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS md5
         FROM "${table_name}" t`,
    );
    out[table_name] = r;
  }
  return out;
}

describePg('Deleting a Hub idea, in Postgres (chunk 10i)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let store: CaptureStore;
  let owner: number;
  let other: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ owner, other }] = await ds.query(
      `SELECT min(id)::int AS owner, max(id)::int AS other FROM users`,
    );
  }, 60_000);

  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });

  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.connect();
    await q.startTransaction();
    // The store's transaction runs on the test's own: everything rolls back after each test.
    const tx = {
      query: (sql: string, params?: unknown[]) => q.query(sql, params),
      transaction: (cb: (m: unknown) => unknown) => cb(q.manager),
    };
    store = new CaptureStore(tx as unknown as DataSource);
  });

  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  const idea = async (ownerUserId: number, title: string) => {
    const [row] = await q.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "state", "words", "source", "title", "ownerUserId")
       VALUES ('idea', 'new', 'in_interview', $1, 'typed', $2, $3) RETURNING "id"`,
      [title, title, ownerUserId],
    );
    return row.id as string;
  };

  /** One row in every table that hangs off an idea, the Needs you card and chat included. */
  const seedChildren = async (ideaId: string, linkTo: string) => {
    const [ref] = await q.query(
      `SELECT s."pieceId", s."id" AS "setId",
              (SELECT "id" FROM "product_hub_matrix_versions" ORDER BY "createdAt" DESC LIMIT 1) AS "matrixId"
         FROM "product_hub_criteria_sets" s WHERE s."isCurrent" LIMIT 1`,
    );
    const [piece] = await q.query(
      `INSERT INTO "product_hub_idea_pieces" ("ideaId", "pieceId", "criteriaSetId", "matrixVersionId", "requirement", "needed")
       VALUES ($1, $2, $3, $4, 'required', true) RETURNING "id"`,
      [ideaId, ref.pieceId, ref.setId, ref.matrixId],
    );
    await q.query(
      `INSERT INTO "product_hub_prd_versions" ("ideaId", "version", "status", "trigger", "body", "author")
       VALUES ($1, 1, 'written', 'edited', '{}'::jsonb, 'hub')`,
      [ideaId],
    );
    await q.query(
      `INSERT INTO "product_hub_check_reopens" ("ideaId", "ideaPieceId", "criterionKey")
       VALUES ($1, $2, 'who_it_affects')`,
      [ideaId, piece.id],
    );
    await q.query(
      `INSERT INTO "product_hub_draft_notes" ("ideaId", "kind", "body") VALUES ($1, 'comment', 'A note')`,
      [ideaId],
    );
    await q.query(
      `INSERT INTO "product_hub_opportunity_chat" ("ideaId", "code", "body") VALUES ($1, 'OPP-T10I', 'Hi')`,
      [ideaId],
    );
    await q.query(
      `INSERT INTO "product_hub_owner_decisions" ("ideaId") VALUES ($1)`,
      [ideaId],
    );
    await q.query(
      `INSERT INTO "product_hub_draft_changes" ("ideaId", "body") VALUES ($1, 'Shorter')`,
      [ideaId],
    );
    await q.query(
      `INSERT INTO "product_hub_idea_pages" ("ideaId", "prdVersion") VALUES ($1, 1)`,
      [ideaId],
    );
    const [run] = await q.query(
      `INSERT INTO "product_hub_interview_runs" ("ideaId", "ideaPieceId", "pass", "trigger", "capUsd", "status")
       VALUES ($1, $2, 'fast', 'start', 1, 'finished') RETURNING "id"`,
      [ideaId, piece.id],
    );
    const [question] = await q.query(
      `INSERT INTO "product_hub_interview_questions"
         ("ideaId", "ideaPieceId", "runId", "criterionKeys", "text", "why", "format", "status", "holderUserId", "heldSince")
       VALUES ($1, $2, $3, ARRAY['problem'], 'Who asked?', 'To size it', 'text', 'passed', $4, now()) RETURNING "id"`,
      [ideaId, piece.id, run.id, other],
    );
    await q.query(
      `INSERT INTO "product_hub_question_moves" ("questionId", "ideaId", "kind", "fromUserId", "toUserId")
       VALUES ($1, $2, 'pass', $3, $4)`,
      [question.id, ideaId, owner, other],
    );
    await q.query(
      `INSERT INTO "product_hub_notifications" ("userId", "kind", "text", "ideaId", "questionId")
       VALUES ($1, 'passed_to_you', 'A question for you', $2, $3)`,
      [other, ideaId, question.id],
    );
    await q.query(
      `INSERT INTO "product_hub_criterion_evidence"
         ("ideaId", "ideaPieceId", "criterionKey", "criteriaSetId", "kind", "grade", "quote", "recordedBy", "recordedByUserId")
       VALUES ($1, $2, 'problem', $3, 'answer', 'met', 'Trainers asked', 'person', $4)`,
      [ideaId, piece.id, ref.setId, owner],
    );
    await q.query(
      `INSERT INTO "product_hub_piece_events" ("ideaId", "ideaPieceId", "kind", "actor")
       VALUES ($1, $2, 'added', 'agent')`,
      [ideaId, piece.id],
    );
    await q.query(
      `INSERT INTO "product_hub_strategy_conflicts"
         ("ideaId", "ideaPieceId", "runId", "criterionKey", "elementId", "statement", "reason")
       VALUES ($1, $2, $3, 'fit', gen_random_uuid(), 'A bet', 'It clashes')`,
      [ideaId, piece.id, run.id],
    );
    await q.query(
      `INSERT INTO "product_hub_bet_decisions" ("ideaId", "ideaPieceId", "runId", "criterionKey", "reason")
       VALUES ($1, $2, $3, 'fit', 'Outside the bets')`,
      [ideaId, piece.id, run.id],
    );
    await q.query(
      `INSERT INTO "product_hub_events" ("ideaId", "kind", "actorKind", "actorUserId")
       VALUES ($1, 'idea_created', 'person', $2)`,
      [ideaId, owner],
    );
    await q.query(
      `INSERT INTO "product_hub_composer_turns" ("askerUserId", "ideaId", "questionId", "words", "mode")
       VALUES ($1, $2, $3, 'start again', 'rule')`,
      [owner, ideaId, question.id],
    );
    // Links both ways.
    await q.query(
      `INSERT INTO "product_hub_idea_links" ("ideaId", "linkedId", "kind", "createdBy")
       VALUES ($1, $2, 'evidence', $3), ($2, $1, 'evidence', $3) ON CONFLICT DO NOTHING`,
      [ideaId, linkTo, owner],
    );
    return { ref, pieceId: piece.id as string };
  };

  const countFor = async (table: string, ideaId: string) => {
    const column =
      table === 'product_hub_idea_links'
        ? `"ideaId" = $1 OR "linkedId" = $1`
        : `"ideaId" = $1`;
    const [r] = await q.query(
      `SELECT count(*)::int AS n FROM "${table}" WHERE ${column}`,
      [ideaId],
    );
    return r.n as number;
  };

  it('the owner deletes: every child row goes, other ideas stay, the old Roadmap is unchanged', async () => {
    const before = await snapshot(q);
    const mine = await idea(owner, 'Quiz export');
    const theirs = await idea(other, 'Bulk upload');
    const { ref } = await seedChildren(mine, theirs);
    await seedChildren(theirs, mine);
    // Evidence on the other idea pointing here: one only a pointer (goes), one with a quote (stays).
    const [theirPiece] = await q.query(
      `SELECT "id" FROM "product_hub_idea_pieces" WHERE "ideaId" = $1`,
      [theirs],
    );
    const [pointer] = await q.query(
      `INSERT INTO "product_hub_criterion_evidence"
         ("ideaId", "ideaPieceId", "criterionKey", "criteriaSetId", "kind", "grade", "linkedIdeaId", "recordedBy", "recordedByUserId")
       VALUES ($1, $2, 'problem', $3, 'source', 'met', $4, 'person', $5) RETURNING "id"`,
      [theirs, theirPiece.id, ref.setId, mine, other],
    );
    const [quoted] = await q.query(
      `INSERT INTO "product_hub_criterion_evidence"
         ("ideaId", "ideaPieceId", "criterionKey", "criteriaSetId", "kind", "grade", "quote", "linkedIdeaId", "recordedBy", "recordedByUserId")
       VALUES ($1, $2, 'problem', $3, 'answer', 'met', 'Seen it too', $4, 'person', $5) RETURNING "id"`,
      [theirs, theirPiece.id, ref.setId, mine, other],
    );
    for (const table of DELETE_CASCADE_TABLES) {
      expect([table, await countFor(table, mine)]).not.toEqual([table, 0]);
    }
    const theirsBefore: Record<string, number> = {};
    for (const table of DELETE_CASCADE_TABLES) {
      if (table !== 'product_hub_idea_links')
        theirsBefore[table] = await countFor(table, theirs);
    }

    expect(await store.deleteIdea(mine, owner)).toEqual({
      deleted: true,
      title: 'Quiz export',
    });

    const [gone] = await q.query(
      `SELECT count(*)::int AS n FROM "product_hub_ideas" WHERE "id" = $1`,
      [mine],
    );
    expect(gone.n).toBe(0);
    for (const table of DELETE_CASCADE_TABLES) {
      expect([table, await countFor(table, mine)]).toEqual([table, 0]);
    }
    // The passed card's chat turn on another idea's question is gone with the question's idea.
    const [turns] = await q.query(
      `SELECT count(*)::int AS n FROM "product_hub_composer_turns" t
         JOIN "product_hub_interview_questions" qq ON qq."id" = t."questionId" WHERE qq."ideaId" = $1`,
      [mine],
    );
    expect(turns.n).toBe(0);
    // The other idea keeps its own rows; its evidence loses only the pointer-only row.
    for (const [table, n] of Object.entries(theirsBefore)) {
      const expected = table === 'product_hub_criterion_evidence' ? n - 1 : n;
      expect([table, await countFor(table, theirs)]).toEqual([table, expected]);
    }
    const ev = await q.query(
      `SELECT "id", "linkedIdeaId" FROM "product_hub_criterion_evidence" WHERE "id" = ANY($1)`,
      [[pointer.id, quoted.id]],
    );
    expect(ev).toEqual([{ id: quoted.id, linkedIdeaId: null }]);

    expect(await snapshot(q)).toEqual(before);
  }, 60_000);

  it("refuses someone else's idea, an Opportunity and an import, and deletes nothing", async () => {
    const before = await snapshot(q);
    const mine = await idea(owner, 'Quiz export');
    await seedChildren(mine, await idea(other, 'Bulk upload'));

    expect(await store.deleteIdea(mine, other)).toEqual({
      deleted: false,
      reason: 'not_owner',
    });

    await q.query(
      `INSERT INTO "product_hub_opportunities" ("ideaId", "code") VALUES ($1, 'OPP-T10I')`,
      [mine],
    );
    expect(await store.deleteIdea(mine, owner)).toEqual({
      deleted: false,
      reason: 'opportunity',
    });
    await q.query(
      `DELETE FROM "product_hub_opportunities" WHERE "ideaId" = $1`,
      [mine],
    );

    await q.query(
      `UPDATE "product_hub_ideas" SET "oldRoadmapCode" = 'OPP-T10I' WHERE "id" = $1`,
      [mine],
    );
    expect(await store.deleteIdea(mine, owner)).toEqual({
      deleted: false,
      reason: 'imported',
    });

    for (const table of DELETE_CASCADE_TABLES) {
      expect([table, await countFor(table, mine)]).not.toEqual([table, 0]);
    }
    expect(await snapshot(q)).toEqual(before);
  }, 60_000);
});
