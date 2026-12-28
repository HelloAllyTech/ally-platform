import { randomUUID } from 'crypto';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { OwnerDecisionStore } from '../owner-decisions/owner-decisions.store';

/**
 * 12-15 (plan.md HP11), against real Postgres: the product owners' decisions. Raw SQL with
 * camelCase columns, a partial unique index and an advisory lock, so only Postgres proves them.
 * The race needs two real transactions, so this spec commits: every row hangs off a "[TEST]" idea
 * that is deleted afterwards (the decisions cascade).
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a migrated database with at least
 * one user, and is skipped otherwise (as in CI).
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Product owner decisions, in Postgres (HP11)', () => {
  let ds: DataSource;
  let store: OwnerDecisionStore;
  let user: number;
  const ideas: string[] = [];
  const agentRows: string[] = [];

  const idea = async () => {
    const [row] = await ds.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "state", "words", "source", "title", "ownerUserId")
       VALUES ('idea', 'new', 'in_interview', '[TEST] words', 'typed', '[TEST] owner decision', $1)
       RETURNING "id"`,
      [user],
    );
    ideas.push(row.id);
    return row.id as string;
  };

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    store = new OwnerDecisionStore(ds);
  }, 60_000);

  afterAll(async () => {
    if (agentRows.length)
      await ds.query(
        `DELETE FROM "product_hub_owner_decisions" WHERE "id" = ANY($1)`,
        [agentRows],
      );
    if (ideas.length)
      await ds.query(`DELETE FROM "product_hub_ideas" WHERE "id" = ANY($1)`, [
        ideas,
      ]);
    if (ds?.isInitialized) await ds.destroy();
  });

  it('sends once by itself, never twice while one waits, and numbers each send again', async () => {
    const id = await idea();
    const first = await store.submit(id, user, { firstOnly: true });
    expect(first).toMatchObject({ ideaId: id, round: 1, status: 'waiting' });
    // Already sent: the automatic send does nothing, and a second waiting row is refused.
    expect(await store.submit(id, user, { firstOnly: true })).toBeNull();
    expect(await store.submit(id, user, { firstOnly: false })).toBeNull();

    const out = await store.decide(
      first!.id,
      id,
      { status: 'rejected', decidedBy: user, feedback: 'Too broad.' },
      async () => true,
    );
    expect(out?.row).toMatchObject({
      status: 'rejected',
      feedback: 'Too broad.',
    });
    // After a rejection the automatic send stays quiet; the creator's send is round 2.
    expect(await store.submit(id, user, { firstOnly: true })).toBeNull();
    const again = await store.submit(id, user, { firstOnly: false });
    expect(again).toMatchObject({ round: 2, status: 'waiting' });

    const rows = await store.forIdea(id);
    expect(rows.map((r) => [r.round, r.status])).toEqual([
      [2, 'waiting'],
      [1, 'rejected'],
    ]);
    expect(rows[1]).toMatchObject({
      title: '[TEST] owner decision',
      ownerUserId: user,
      decidedBy: user,
    });
  });

  it('first decision wins: two owners deciding at once, one claims it and the other gets nothing', async () => {
    const id = await idea();
    const row = await store.submit(id, user, { firstOnly: true });
    let thenRuns = 0;
    const [a, b] = await Promise.all([
      store.decide(
        row!.id,
        id,
        {
          status: 'accepted',
          decidedBy: user,
          assignee: 'person',
          assigneeUserId: user,
        },
        async () => {
          thenRuns += 1;
          // Hold the lock a moment so the other decision really waits on it.
          await new Promise((r) => setTimeout(r, 150));
          return 'a';
        },
      ),
      store.decide(
        row!.id,
        id,
        { status: 'rejected', decidedBy: user, feedback: 'No.' },
        async () => {
          thenRuns += 1;
          return 'b';
        },
      ),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(thenRuns).toBe(1);
    const [now] = await store.forIdea(id);
    expect(now.status).toBe(a ? 'accepted' : 'rejected');
  });

  it('a decision whose follow-up throws is undone: the row still waits', async () => {
    const id = await idea();
    const row = await store.submit(id, user, { firstOnly: true });
    await expect(
      store.decide(
        row!.id,
        id,
        {
          status: 'accepted',
          decidedBy: user,
          assignee: 'builder',
          assigneeUserId: null,
        },
        async () => {
          throw new Error('not ready');
        },
      ),
    ).rejects.toThrow('not ready');
    const [now] = await store.forIdea(id);
    expect(now.status).toBe('waiting');
    expect(await store.waiting(500)).toEqual(
      expect.arrayContaining([
        // 12-22: a manual row has no draft, so no draft summary; 12-24: its creator's words.
        expect.objectContaining({
          id: row!.id,
          draftSummary: null,
          ideaWords: expect.any(String),
        }),
      ]),
    );
  });

  it('lists assigned work until seen, and withdraws a waiting one when the idea closes', async () => {
    const id = await idea();
    const row = await store.submit(id, user, { firstOnly: true });
    await store.decide(
      row!.id,
      id,
      {
        status: 'accepted',
        decidedBy: user,
        assignee: 'person',
        assigneeUserId: user,
      },
      async () => true,
    );
    // 12-24: what I gave to myself is not news to me, but it is among what I decided.
    expect(
      (await store.assignedTo(user, 500)).some((r) => r.id === row!.id),
    ).toBe(false);
    expect((await store.decidedBy(user, 500))[0]).toMatchObject({
      id: row!.id,
      status: 'accepted',
    });
    // Decided by someone else (here: nobody on record), it waits on me until I open it.
    await ds.query(
      `UPDATE "product_hub_owner_decisions" SET "decidedBy" = NULL WHERE "id" = $1`,
      [row!.id],
    );
    expect(
      (await store.assignedTo(user, 500)).some((r) => r.id === row!.id),
    ).toBe(true);
    expect(await store.markSeen(row!.id, user)).toBe(true);
    expect(await store.markSeen(row!.id, user)).toBe(false);
    expect(
      (await store.assignedTo(user, 500)).some((r) => r.id === row!.id),
    ).toBe(false);

    const other = await idea();
    await store.submit(other, user, { firstOnly: true });
    expect(await store.withdrawWaiting(other)).toBe(1);
    expect((await store.forIdea(other))[0].status).toBe('withdrawn');
    // Reopened and settled again: the automatic send goes out as round 2.
    const resent = await store.submit(other, user, { firstOnly: true });
    expect(resent).toMatchObject({ round: 2, status: 'waiting' });
    expect(await store.submit(other, user, { firstOnly: true })).toBeNull();
  });

  it('keeps draft changes asked for in words, and reaps one left working', async () => {
    const id = await idea();
    const c = await store.insertChange({
      ideaId: id,
      userId: user,
      body: 'Add Hindi.',
    });
    await store.reapChanges(id, new Date(Date.now() + 1000));
    const [row] = await store.changes(id, 10);
    expect(row).toMatchObject({ id: c, status: 'failed', body: 'Add Hindi.' });
    await store.finishChange(c, {
      status: 'applied',
      reply: 'Added.',
      section: 'scope',
      heading: 'Scope',
      version: 3,
    });
    expect((await store.changes(id, 10))[0]).toMatchObject({
      status: 'applied',
      heading: 'Scope',
      version: 3,
    });
  });

  it('reads the product owners from Settings, falling back to the product owner', async () => {
    const ids = await store.ownerIds();
    expect(Array.isArray(ids)).toBe(true);
    ids.forEach((n) => expect(Number.isInteger(n)).toBe(true));
  });

  it('origin: a sent idea is manual; an agent row needs a draft and no idea; first claim wins on the draft', async () => {
    const id = await idea();
    const sent = await store.submit(id, user, { firstOnly: true });
    expect(sent).toMatchObject({ origin: 'manual', generatedDraftId: null });
    // The CHECK ties each origin to its subject.
    await expect(
      ds.query(
        `INSERT INTO "product_hub_owner_decisions" ("origin", "ideaId") VALUES ('agent', $1)`,
        [id],
      ),
    ).rejects.toThrow();
    await expect(
      ds.query(
        `INSERT INTO "product_hub_owner_decisions" ("origin") VALUES ('manual')`,
      ),
    ).rejects.toThrow();
    const draft = randomUUID();
    const [g] = await ds.query(
      `INSERT INTO "product_hub_owner_decisions" ("origin", "generatedDraftId") VALUES ('agent', $1) RETURNING "id"`,
      [draft],
    );
    agentRows.push(g.id);
    // One waiting row per draft.
    await expect(
      ds.query(
        `INSERT INTO "product_hub_owner_decisions" ("origin", "generatedDraftId") VALUES ('agent', $1)`,
        [draft],
      ),
    ).rejects.toThrow();
    // An agent row has no idea, yet still reads back (LEFT JOIN).
    expect(await store.one(g.id)).toMatchObject({
      origin: 'agent',
      ideaId: null,
      generatedDraftId: draft,
      title: null,
      ownerUserId: null,
    });
    const claim = {
      status: 'rejected' as const,
      decidedBy: user,
      feedback: '[TEST] not a real pain',
    };
    const [a, b] = await Promise.all([
      store.decideGenerated(g.id, draft, claim, async () => 'a'),
      store.decideGenerated(g.id, draft, claim, async () => 'b'),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });

  it('reads rejection feedback since a time, both origins, oldest first, with the decision id', async () => {
    const since = new Date(Date.now() - 60_000);
    const id = await idea();
    const row = await store.submit(id, user, { firstOnly: true });
    await store.decide(
      row!.id,
      id,
      { status: 'rejected', decidedBy: user, feedback: '[TEST] needs a user' },
      async () => true,
    );
    const out = await store.rejectionFeedbackSince(since, 500);
    const manual = out.find((r) => r.decisionId === row!.id);
    expect(manual).toMatchObject({
      origin: 'manual',
      ideaId: id,
      generatedDraftId: null,
      feedback: '[TEST] needs a user',
    });
    expect(
      out.some((r) => r.origin === 'agent' && agentRows.includes(r.decisionId)),
    ).toBe(true);
    const times = out.map((r) => new Date(r.decidedAt).getTime());
    expect([...times].sort((x, y) => x - y)).toEqual(times);
    expect(
      await store.rejectionFeedbackSince(new Date(Date.now() + 60_000), 500),
    ).toEqual([]);
  });
});
