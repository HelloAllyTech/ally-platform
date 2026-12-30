import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { DecisionCardStore } from '../decision-cards/decision-cards.store';
import { OpportunityStore } from '../opportunities/opportunities.store';
import type { OutcomeFigure } from '../outcomes/outcomes.constants';
import { BetResultStore } from '../outcomes/bet-result.store';
import { outcomeCard } from '../outcomes/outcomes.rules';
import { OutcomeStore } from '../outcomes/outcomes.store';

/**
 * Outcomes of accepted proposals (12-25) against real Postgres: the stores' raw SQL. Runs only
 * when `PRODUCT_HUB_TEST_DB` is a connection URL to a migrated database; every test is rolled back.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

const DAY = 86_400_000;
const NOW = new Date();
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const CUTOFF = ago(28);
const figure = (value: string): OutcomeFigure => ({
  value,
  source: 'Analytics',
  at: NOW.toISOString(),
  why: null,
});

describePg('Outcomes, in Postgres (12-25)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let db: DataSource;
  let store: OutcomeStore;
  let user: number;
  let run: string;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS "user" FROM users`);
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
    store = new OutcomeStore(db);
    await q.query(
      `INSERT INTO "product_hub_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
    );
    await q.query(
      `UPDATE "product_hub_settings" SET "outcomesSince" = $1 WHERE "id" = 1`,
      [ago(60)],
    );
    [{ id: run }] = await q.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status")
       VALUES ('manual', 'finished') RETURNING "id"`,
    );
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  let n = 0;
  /** A released Opportunity accepted from the agent's proposal, unless `over` says otherwise. */
  const opportunity = async (
    over: {
      became?: Date;
      released?: Date | null;
      proposed?: boolean;
      imported?: boolean;
      prd?: object;
    } = {},
  ) => {
    const code = `OPP-T${++n}`;
    const [idea] = await q.query(
      `INSERT INTO "product_hub_ideas"
         ("kind", "status", "words", "source", "title", "ownerUserId", "state", "oldRoadmapCode")
       VALUES ('idea', 'ready_for_interview', 'w', 'typed', 'Export scores', $1, 'opportunity', $2)
       RETURNING "id"`,
      [user, over.imported ? code : null],
    );
    const became = over.became ?? ago(50);
    const [o] = await q.query(
      `INSERT INTO "product_hub_opportunities"
         ("ideaId", "code", "becameAt", "lockedAt", "releasedAt", "leaderUserId")
       VALUES ($1, $2, $3, $3, $4, $5) RETURNING "id"`,
      [
        idea.id,
        code,
        became,
        over.released === undefined ? ago(29) : over.released,
        user,
      ],
    );
    if (over.proposed !== false)
      await q.query(
        `INSERT INTO "product_hub_generated_drafts"
           ("runId", "themeKey", "title", "summary", "state", "opportunityId", "prd", "card")
         VALUES ($1, 't', 't', 'A summary.', 'accepted', $2, $3::jsonb, '{"problem":"A problem."}')`,
        [
          run,
          o.id,
          JSON.stringify(over.prd ?? { success_signal: 'Exports rise' }),
        ],
      );
    return { id: o.id as string, code };
  };
  const PAGE = (
    by: string,
    metricId = '00000000-0000-4000-8000-000000000001',
  ) => ({
    bet: { build: 'a shed', who: 'gardeners', metricId, from: 40, to: 55, by },
    metric: { id: metricId, name: 'Beds planted', unit: '%', direction: 'up' },
    check: { kind: 'before_after' },
  });
  const onDraft = (id: string, page: object) =>
    q.query(
      `UPDATE "product_hub_generated_drafts" SET "onePage" = $2::jsonb WHERE "opportunityId" = $1`,
      [id, JSON.stringify(page)],
    );
  const isoDay = (d: Date) => d.toISOString().slice(0, 10);
  const set = (id: string, column: string, value: unknown) =>
    q.query(
      `UPDATE "product_hub_opportunities" SET "${column}" = $2 WHERE "id" = $1`,
      [id, value],
    );
  const openOf = async (code: string) =>
    (await store.open()).find((c) => c.code === code);

  it('saves the first figure, for the agent’s proposals only', async () => {
    const a = await opportunity();
    const old = await opportunity({ prd: { success: 'Fewer calls' } });
    const manual = await opportunity({ proposed: false });
    expect(await store.toCapture(a.id)).toEqual({ signal: 'Exports rise' });
    expect(await store.toCapture(old.id)).toEqual({ signal: 'Fewer calls' });
    expect(await store.toCapture(manual.id)).toBeNull();
    await store.saveBefore(a.id, { ...figure('exports: 1'), sql: 'SELECT 1' });
    await store.saveBefore(a.id, figure('exports: 2'));
    expect(await store.toCapture(a.id)).toBeNull();
    const facts = await new OpportunityStore(db).byCode(a.code);
    expect(facts?.figureBefore?.value).toBe('exports: 1');
    // The query is for the figure after, not for a page.
    expect(facts?.figureBefore).not.toHaveProperty('sql');
  });

  it('waits for the day the bet named, and needs no figure of its own', async () => {
    const due = await opportunity();
    await onDraft(due.id, PAGE(isoDay(ago(2))));
    const early = await opportunity();
    await onDraft(early.id, PAGE(isoDay(ago(-9))));
    expect(await store.toCapture(due.id)).toBeNull();
    await store.openDue(CUTOFF, NOW);
    expect(await openOf(early.code)).toBeUndefined();
    expect(await openOf(due.code)).toMatchObject({
      opportunityId: due.id,
      page: { bet: { to: 55 } },
    });
  });

  it('asks about a person’s own PRD by the page they sent, and only that', async () => {
    const o = await opportunity({ proposed: false });
    const [{ ideaId }] = await q.query(
      `SELECT "ideaId" FROM "product_hub_opportunities" WHERE "id" = $1`,
      [o.id],
    );
    const [p] = await q.query(
      `INSERT INTO "product_hub_idea_pages" ("ideaId", "prdVersion", "onePage", "capUsd", "status", "passed")
       VALUES ($1, 1, $2::jsonb, 1, 'done', true) RETURNING "id"`,
      [ideaId, JSON.stringify(PAGE(isoDay(ago(2))))],
    );
    await q.query(
      `INSERT INTO "product_hub_owner_decisions"
         ("ideaId", "round", "submittedBy", "submittedAt", "ideaPageId", "status", "decidedAt", "decidedBy", "assignee")
       VALUES ($1, 1, $2, now(), $3, 'accepted', now(), $2, 'person')`,
      [ideaId, user, p.id],
    );
    const results = new BetResultStore(db);
    expect(await results.bets(o.id)).toMatchObject([
      { code: o.code, page: { bet: { to: 55 } }, answer: null },
    ]);
    const was = await results.decided();
    expect(was.approved).toBeGreaterThanOrEqual(1);
    await store.openDue(CUTOFF, NOW);
    const c = (await openOf(o.code))!;
    expect(c.page).toMatchObject({ bet: { to: 55 } });
    // "Too early" says nothing until it isn't asked again.
    await store.ask(c.id, [], [user], NOW);
    await store.settle(c.id, 'too_early', 'Wait.', user, NOW);
    expect((await results.bets(o.id))[0]).toMatchObject({ answer: null });
  });

  it('reads each metric’s days, a correction in place of what it corrects', async () => {
    const [m] = await q.query(
      `INSERT INTO "product_hub_metrics" ("name") VALUES ('Beds planted') RETURNING "id"`,
    );
    for (const [value, on, at] of [
      [40, '2026-12-01', '2026-12-01'],
      [50, '2026-12-20', '2026-12-20'],
      [47, '2026-12-20', '2026-12-21'],
    ])
      await q.query(
        `INSERT INTO "product_hub_metric_values" ("metricId", "value", "measuredOn", "createdAt")
         VALUES ($1, $2, $3, $4)`,
        [m.id, value, on, at],
      );
    const results = new BetResultStore(db);
    expect((await results.days([m.id])).get(m.id)).toEqual([
      { value: 40, measuredOn: '2026-12-01' },
      { value: 47, measuredOn: '2026-12-20' },
    ]);
    expect((await results.days([])).size).toBe(0);
    const o = await opportunity();
    await onDraft(o.id, PAGE('2026-12-10', m.id));
    expect((await results.bets()).some((b) => b.code === o.code)).toBe(true);
    await set(o.id, 'notPursuingAt', NOW);
    expect((await results.bets()).some((b) => b.code === o.code)).toBe(false);
  });

  it('asks about a proposal four weeks after release, once', async () => {
    const due = await opportunity();
    const others = [
      await opportunity({ released: ago(27) }),
      await opportunity({ released: null }),
      await opportunity({ became: ago(61) }),
      await opportunity({ proposed: false }),
      await opportunity({ imported: true }),
    ];
    const aside = await opportunity();
    await set(aside.id, 'notPursuingAt', NOW);
    const archived = await opportunity();
    await set(archived.id, 'archivedAt', NOW);
    await store.openDue(CUTOFF, NOW);
    await store.openDue(CUTOFF, NOW);
    expect(await openOf(due.code)).toMatchObject({
      round: 1,
      title: 'Export scores',
      problem: 'A problem.',
      leaderUserId: user,
      askedUserIds: [],
      live: true,
    });
    expect(await store.of(due.id)).toHaveLength(1);
    for (const o of [...others, aside, archived])
      expect(await store.of(o.id)).toEqual([]);
  });

  it('moves on, keeps the first figure and settles once', async () => {
    const o = await opportunity();
    await store.openDue(CUTOFF, NOW);
    const { id } = (await openOf(o.code))!;
    expect(await store.ask(id, [], [user], NOW)).toBe(true);
    expect(await store.ask(id, [], [user], NOW)).toBe(false);
    expect((await store.saveAfter(id, figure('exports: 5'))).value).toBe(
      'exports: 5',
    );
    expect((await store.saveAfter(id, figure('exports: 6'))).value).toBe(
      'exports: 5',
    );
    expect(await store.settle(id, 'partly', 'Half.', user, NOW)).toEqual([
      user,
    ]);
    expect(await store.settle(id, 'no', null, user, NOW)).toBeNull();
    await store.withdraw(id);
    const [seen] = await store.of(o.id);
    expect(seen).toMatchObject({
      round: 1,
      status: 'answered',
      answer: 'partly',
      note: 'Half.',
      answeredBy: { userId: user },
    });
    expect(seen.figureAfter?.value).toBe('exports: 5');
    await store.openDue(new Date(NOW.getTime() + DAY), NOW);
    expect(await store.of(o.id)).toHaveLength(1);
    expect(typeof (await store.reminderWorkingDays())).toBe('number');
  });

  it('asks once more after "Too early", then closes', async () => {
    const o = await opportunity();
    await store.openDue(CUTOFF, NOW);
    const first = (await openOf(o.code))!;
    await store.settle(first.id, 'too_early', null, user, NOW);
    await store.openDue(CUTOFF, NOW);
    expect(await store.of(o.id)).toHaveLength(1);
    const later = new Date(NOW.getTime() + 29 * DAY);
    await store.openDue(new Date(NOW.getTime() + DAY), later);
    const second = (await openOf(o.code))!;
    expect(second.round).toBe(2);
    await store.settle(second.id, 'too_early', null, user, later);
    await store.openDue(new Date(NOW.getTime() + 60 * DAY), later);
    expect((await store.of(o.id)).map((c) => c.status)).toEqual([
      'answered',
      'closed',
    ]);
  });

  it('is no longer live once reopened, and is asked again after a new release', async () => {
    const o = await opportunity();
    await store.openDue(CUTOFF, NOW);
    await set(o.id, 'releasedAt', null);
    const c = (await openOf(o.code))!;
    expect(c.live).toBe(false);
    await store.withdraw(c.id);
    expect(await store.of(o.id)).toEqual([]);
    await set(o.id, 'releasedAt', ago(28));
    await store.openDue(CUTOFF, NOW);
    expect((await openOf(o.code))?.round).toBe(1);
  });

  it('keeps why work stopped', async () => {
    const o = await opportunity();
    const opps = new OpportunityStore(db);
    const facts = (await opps.byCode(o.code))!;
    await opps.applyChange({
      opportunityId: o.id,
      ideaId: facts.ideaId,
      by: user,
      patch: { archivedAt: NOW, stopReason: 'no_time', stopNote: 'Later.' },
      event: { kind: 'archived', detail: {} },
    });
    expect(await opps.byCode(o.code)).toMatchObject({
      stopReason: 'no_time',
      stopNote: 'Later.',
    });
  });

  it('refuses a second answer to a card, and one to a withdrawn card', async () => {
    const o = await opportunity();
    await store.openDue(CUTOFF, NOW);
    const c = (await openOf(o.code))!;
    const cards = new DecisionCardStore(db);
    const { row } = await cards.insert(outcomeCard(c, user));
    expect(await cards.answer(row.id, user, { optionKey: 'yes' })).toBe(true);
    expect(await cards.answer(row.id, user, { optionKey: 'no' })).toBe(false);
    expect((await cards.one(row.id))?.answer).toEqual({ optionKey: 'yes' });
    expect(await cards.reopen(row.id, user)).toBe(true);
    expect(await cards.withdraw(row.source, row.externalRef)).toBe(true);
    expect(await cards.withdraw(row.source, row.externalRef)).toBe(false);
    expect(await cards.skip(row.id, user)).toBe(false);
  });
});
