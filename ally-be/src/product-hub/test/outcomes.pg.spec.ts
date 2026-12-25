import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { DecisionCardStore } from '../decision-cards/decision-cards.store';
import { OpportunityStore } from '../opportunities/opportunities.store';
import type { OutcomeFigure } from '../outcomes/outcomes.constants';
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
