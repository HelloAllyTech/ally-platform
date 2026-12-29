import { randomUUID } from 'crypto';
import 'reflect-metadata';
import { DataSource, QueryRunner } from 'typeorm';
import { OwnerDecisionStore } from '../owner-decisions/owner-decisions.store';
import { GeneratorStore } from '../generator/generator.store';
import { MetricsStore } from '../shelf/metrics.store';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { ShelfStore } from '../shelf/shelf.store';
import { METRIC, rawPage } from './shelf.fixtures';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** The shelf's raw SQL. Every row is rolled back: each store runs inside one test transaction. */
describePg('The shelf, in Postgres (12-29)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let user: number;
  let shelf: ShelfStore;
  let metrics: MetricsStore;
  let generator: GeneratorStore;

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
    const db = {
      query: (sql: string, p?: unknown[]) => q.query(sql, p),
      transaction: (fn: (m: unknown) => unknown) => fn(q.manager),
      manager: q.manager,
    } as unknown as DataSource;
    shelf = new ShelfStore(db);
    metrics = new MetricsStore(db);
    generator = new GeneratorStore(db);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  const run = async (trigger = 'manual') =>
    (
      await q.query(
        `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "capUsd")
         VALUES ($1, 'finished', 1) RETURNING "id"`,
        [trigger],
      )
    )[0].id as string;

  const page = parseOnePage(rawPage(), [METRIC]) as OnePage;

  const draft = async (state: string, onePage: OnePage | null) =>
    (
      await q.query(
        `INSERT INTO "product_hub_generated_drafts" ("runId", "themeKey", "title", "summary", "prd", "state", "onePage")
         VALUES ($1, $2, 't', 's', '{"problem":"p"}', $3, $4::jsonb) RETURNING "id"`,
        [await run(), randomUUID(), state, onePage && JSON.stringify(onePage)],
      )
    )[0].id as string;

  const decision = async (draftId: string) =>
    (
      await q.query(
        `INSERT INTO "product_hub_owner_decisions" ("origin", "generatedDraftId", "round", "submittedAt")
         VALUES ('agent', $1, 1, now()) RETURNING "id"`,
        [draftId],
      )
    )[0].id as string;

  const row = async (table: string, id: string) =>
    (await q.query(`SELECT * FROM "${table}" WHERE "id" = $1`, [id]))[0];

  it('keeps every measurement: the newest day is today’s value, and a correction wins its day', async () => {
    const id = await metrics.insert(
      { name: 'M', unit: '%', direction: 'down', how: 'h', goalId: null },
      user,
    );
    const mine = async () => (await metrics.current()).find((m) => m.id === id);
    expect(await mine()).toMatchObject({ value: null, measuredOn: null });
    await metrics.addValue(id, { value: 5, measuredOn: '2026-12-02' }, user);
    await metrics.addValue(id, { value: 9, measuredOn: '2026-12-01' }, user);
    // now() is one instant inside a transaction: the correction is a moment later.
    await q.query(
      `INSERT INTO "product_hub_metric_values" ("metricId", "value", "measuredOn", "createdBy", "createdAt")
       VALUES ($1, 5.5, '2026-12-02', $2, now() + interval '1 second')`,
      [id, user],
    );
    expect(await mine()).toMatchObject({
      value: 5.5,
      measuredOn: '2026-12-02',
      direction: 'down',
    });
    expect(
      (await metrics.values([id])).get(id)!.map((v) => [v.measuredOn, v.value]),
    ).toEqual([
      ['2026-12-02', 5.5],
      ['2026-12-01', 9],
    ]);
    expect(await metrics.update(id, { name: 'N', goalId: 'g' })).toBe(true);
    expect(await mine()).toMatchObject({ name: 'N', goalId: 'g', unit: '%' });
    expect(await metrics.archive(id)).toBe(true);
    expect(await mine()).toBeUndefined();
    expect(await metrics.archive(id)).toBe(false);
    expect(
      await metrics.addValue(id, { value: 1, measuredOn: '2026-12-03' }, user),
    ).toBe(false);
  });

  it('sends proposals from before the shelf back through the checks, once, and leaves the rest', async () => {
    const old = await draft('with_owner', null);
    const oldDecision = await decision(old);
    const asking = await draft('asking', null);
    const fresh = await draft('with_owner', page);
    const freshDecision = await decision(fresh);
    const accepted = await draft('accepted', null);
    expect(await shelf.recheckOld()).toBeGreaterThanOrEqual(2);
    for (const id of [old, asking])
      expect(await row('product_hub_generated_drafts', id)).toMatchObject({
        state: 'candidate',
        reaction: null,
        draftRunId: null,
        againAt: expect.any(Date),
      });
    expect(await row('product_hub_owner_decisions', oldDecision)).toMatchObject(
      {
        status: 'withdrawn',
        reason: 'recheck',
      },
    );
    expect(
      await row('product_hub_owner_decisions', freshDecision),
    ).toMatchObject({ status: 'waiting' });
    expect((await row('product_hub_generated_drafts', accepted)).state).toBe(
      'accepted',
    );
    expect(await shelf.recheckOld()).toBe(0);
    // Back in line, but not a card a new run may retire.
    expect(
      (await generator.openCandidates(200)).some((d) => d.id === old),
    ).toBe(false);
    await generator.pickStrongest(200);
    expect((await generator.likedToDraft(200)).map((d) => d.id)).toContain(old);
  });

  it('sent back: written next, then waits again as a new round', async () => {
    const id = await draft('with_owner', page);
    const first = await decision(id);
    const decisions = new OwnerDecisionStore({
      transaction: (fn: any) => fn(q.manager),
      query: (s: string, p?: unknown[]) => q.query(s, p),
    } as never);
    const done = await decisions.decideGenerated(
      first,
      id,
      {
        status: 'withdrawn',
        decidedBy: user,
        feedback: 'Make it smaller',
        reason: 'sent_back',
      },
      (m) => shelf.sendBack(m, id, 'Make it smaller', user),
    );
    expect(done).toBeTruthy();
    expect(await row('product_hub_owner_decisions', first)).toMatchObject({
      status: 'withdrawn',
      feedback: 'Make it smaller',
      reason: 'sent_back',
    });
    const [next] = await generator.likedToDraft(5);
    expect(next).toMatchObject({
      id,
      againComment: 'Make it smaller',
      onePage: { bet: { to: 55 } },
    });
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "state" = 'asking' WHERE "id" = $1`,
      [id],
    );
    await generator.sendToOwners(id);
    const rounds = await q.query(
      `SELECT "round", "status" FROM "product_hub_owner_decisions" WHERE "generatedDraftId" = $1 ORDER BY "round"`,
      [id],
    );
    expect(rounds).toEqual([
      { round: 1, status: 'withdrawn' },
      { round: 2, status: 'waiting' },
    ]);
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "state" = 'dropped', "dropReason" = 'why', "updatedAt" = now() WHERE "id" = $1`,
      [id],
    );
    expect(await shelf.fellOut(new Date(Date.now() - 60_000))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id,
          reason: 'why',
          comment: 'Make it smaller',
        }),
      ]),
    );
  });

  it('keeps hand edits, questions and their answers, oldest first', async () => {
    const id = await draft('with_owner', page);
    const mini = { userStories: ['a'], existing: [], notIncluded: [] };
    const edited = {
      title: 'New',
      onePage: { ...page, bet: { ...page.bet, to: 60 } },
      miniPrd: mini,
      changed: ['title', 'the bet'],
    };
    const by = { userId: user, before: { title: 't' } };
    expect(await shelf.saveEdit(id, edited, by)).toBe(true);
    expect(await generator.draft(id)).toMatchObject({
      title: 'New',
      onePage: { bet: { to: 60 } },
      miniPrd: mini,
    });
    const asked = await shelf.ask(id, user, 'Why?');
    await shelf.answer(asked, 'Because.');
    expect(
      (await shelf.talk(id)).map((t) => [t.kind, t.body, t.status, t.reply]),
    ).toEqual(
      expect.arrayContaining([
        ['edit', 'Changed title, the bet.', 'done', null],
        ['question', 'Why?', 'done', 'Because.'],
      ]),
    );
    // Cut short by a deploy: it reads as failed, not as working for ever.
    const cut = await shelf.ask(id, user, 'Lost?');
    await q.query(
      `UPDATE "product_hub_draft_talk" SET "createdAt" = now() - interval '1 hour' WHERE "id" = $1`,
      [cut],
    );
    expect((await shelf.talk(id)).find((t) => t.id === cut)!.status).toBe(
      'failed',
    );
    await shelf.saveParts(q.manager, id, { ...mini, notIncluded: ['b'] });
    expect((await generator.draft(id))!.miniPrd!.notIncluded).toEqual(['b']);
    const decided = await draft('accepted', page);
    expect(await shelf.saveEdit(decided, edited, by)).toBe(false);
  });

  it('counts what waits: people’s own, unwritten problems, and the day’s writing', async () => {
    const [people, before, writes] = [
      await shelf.peopleWaiting(),
      await shelf.backlog(),
      await shelf.writesSince(new Date(Date.now() - 60_000)),
    ];
    await draft('candidate', null);
    await run('candidate');
    expect(await shelf.peopleWaiting()).toBe(people);
    expect(await shelf.backlog()).toBe(before + 1);
    expect(await shelf.writesSince(new Date(Date.now() - 60_000))).toBe(
      writes + 1,
    );
  });
});
