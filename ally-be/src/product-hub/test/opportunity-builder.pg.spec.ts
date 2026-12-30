import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { HubBuilderAdapter } from '../opportunities/opportunity-builder.port';
import { OpportunityStore } from '../opportunities/opportunities.store';

/**
 * 12-15, against real Postgres: the build state "Send to Builder" reads from Builder's own tables
 * (camelCase columns, so a wrong name only fails here). Read-only: it inserts a session, a run
 * and a pull request inside one transaction that is rolled back.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a migrated database with at least
 * one user, and is skipped otherwise (as in CI).
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg("Send to Builder's build state, in Postgres (12-15)", () => {
  let ds: DataSource;
  let q: QueryRunner;
  let user: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
  }, 60_000);

  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });

  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.connect();
    await q.startTransaction();
  });

  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  it("reads a session's status, whether a build ran, and its pull requests", async () => {
    const [{ id }] = await q.query(
      `INSERT INTO "builder_sessions" ("title", "slug", "status", "createdBy", "updatedBy")
       VALUES ('[TEST] OPP-0000 · hub', 'test-hub-' || gen_random_uuid(), 'BUILDING', $1, $1)
       RETURNING "id"`,
      [user],
    );
    const before = await new HubBuilderAdapter(
      null as never,
      null as never,
      null as never,
      q.manager as never,
    ).states([id]);
    expect(before.get(id)).toEqual({
      sessionId: id,
      status: 'BUILDING',
      started: false,
      prs: [],
    });
    await q.query(
      `INSERT INTO "builder_pull_requests" ("sessionId", "repo", "branch", "prNumber", "prUrl", "state", "mergedAt")
       VALUES ($1, 'ally-be', 'b', 7, 'https://example.org/pr/7', 'closed', now())`,
      [id],
    );
    const after = await new HubBuilderAdapter(
      null as never,
      null as never,
      null as never,
      q.manager as never,
    ).states([id]);
    expect(after.get(id)?.prs).toEqual([
      {
        repo: 'ally-be',
        number: 7,
        url: 'https://example.org/pr/7',
        state: 'closed',
        merged: true,
        mergedAt: expect.any(Date),
      },
    ]);
  });

  it('makes a New Opportunity by hand: an idea at Opportunity, a code, its leader and events', async () => {
    const store = new OpportunityStore(q.manager as never);
    const made = await store.createManual({
      ownerUserId: user,
      title: '[TEST] New Opportunity',
      words: 'A problem.\n\nIn scope: a thing.',
      leaderUserId: user,
    });
    expect(made.code).toMatch(/^OPP-\d{4,}$/);
    const facts = await store.byCode(made.code);
    expect(facts).toMatchObject({
      title: '[TEST] New Opportunity',
      words: 'A problem.\n\nIn scope: a thing.',
      ideaState: 'opportunity',
      ownerUserId: user,
      leaderUserId: user,
      imported: false,
    });
    const kinds = (await store.events(made.opportunityId)).map((e) => e.kind);
    expect(kinds.sort()).toEqual(['generated', 'leader_chosen']);
  });
});
