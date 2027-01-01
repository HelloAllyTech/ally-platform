import { randomUUID } from 'crypto';
import 'reflect-metadata';
import { DataSource, QueryRunner } from 'typeorm';
import { OwnerDecisionStore } from '../owner-decisions/owner-decisions.store';
import { GeneratorStore } from '../generator/generator.store';
import { MetricsStore } from '../shelf/metrics.store';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { ShelfStore } from '../shelf/shelf.store';
import { directPage, METRIC, rawPage } from './shelf.fixtures';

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
    // One written the new way stays (12-30).
    const mine = parseOnePage(
      directPage(),
      [METRIC],
      new Date(),
      true,
    ) as OnePage;
    const fresh = await draft('with_owner', mine);
    const freshDecision = await decision(fresh);
    const accepted = await draft('accepted', null);
    const [doubted, built] = [
      await draft('dropped', null),
      await draft('dropped', null),
    ];
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "dropReason" = CASE WHEN "id" = $1
         THEN 'the critic said no: a guess' ELSE 'Ally already has this: x' END WHERE "id" IN ($1, $2)`,
      [doubted, built],
    );
    expect(await shelf.recheckOld()).toBeGreaterThanOrEqual(3);
    expect((await row('product_hub_generated_drafts', built)).state).toBe(
      'dropped',
    );
    for (const id of [old, asking, doubted])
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

  it('gives an idea its session gave up on one more session, once', async () => {
    const closed = async (versions: number, why: string) => {
      const id = await draft('dropped', null);
      const r = await run('candidate');
      await q.query(
        `UPDATE "product_hub_generated_drafts" SET "draftRunId" = $2, "dropReason" = $3 WHERE "id" = $1`,
        [id, r, why],
      );
      const { themeKey } = await row('product_hub_generated_drafts', id);
      await q.query(
        `UPDATE "product_hub_generation_runs" SET "report" = $2::jsonb WHERE "id" = $1`,
        [r, JSON.stringify({ sessions: { [themeKey]: { versions } } })],
      );
      return id;
    };
    const [tried, atOnce, again] = [
      await closed(3, 'session closed: nobody could count it'),
      await closed(0, 'session closed: a bug'),
      await closed(3, 'its session found no PRD: nobody could count it'),
    ];
    expect(await shelf.recheckOld()).toBeGreaterThanOrEqual(1);
    const states = [];
    for (const id of [tried, atOnce, again])
      states.push((await row('product_hub_generated_drafts', id)).state);
    expect(states).toEqual(['candidate', 'dropped', 'dropped']);
  });

  it('sends a PRD written under older rules back, unless a person worked on it', async () => {
    const mine = parseOnePage(
      directPage(),
      [METRIC],
      new Date(),
      true,
    ) as OnePage;
    const old = await draft('with_owner', page);
    const edited = await draft('with_owner', page);
    // A bet on its own number, from before the rules it was written under were kept.
    const second = await draft('with_owner', { ...mine, rules: undefined });
    const fresh = await draft('with_owner', mine);
    const [repeat, plainBug] = [
      await draft('dropped', null),
      await draft('dropped', null),
    ];
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "dropReason" = CASE WHEN "id" = $1
         THEN 'Same root cause as “X”.' ELSE 'This is only a bug fix, for Bug Hunter: x' END
        WHERE "id" IN ($1, $2)`,
      [repeat, plainBug],
    );
    for (const id of [old, edited, second, fresh]) await decision(id);
    await q.query(
      `INSERT INTO "product_hub_draft_talk" ("draftId", "userId", "kind", "body")
       VALUES ($1, $2, 'edit', 'the bet')`,
      [edited, user],
    );
    await shelf.recheckOld();
    const state = async (id: string) =>
      (await row('product_hub_generated_drafts', id)).state;
    expect(
      await Promise.all(
        [old, second, repeat, edited, fresh, plainBug].map(state),
      ),
    ).toEqual([
      'candidate',
      'candidate',
      'candidate',
      'with_owner',
      'with_owner',
      'dropped',
    ]);
    expect((await generator.waitingPrds()).map((p) => p.id)).toEqual(
      expect.arrayContaining([edited, fresh]),
    );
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
    const by = {
      userId: user,
      before: { title: 't', onePage: page, miniPrd: null },
    };
    expect(await shelf.saveEdit(id, edited, by)).toBe(true);
    // Made on a version that is no longer there: refused, and what is there stays.
    expect(await shelf.saveEdit(id, { ...edited, title: 'Late' }, by)).toBe(
      false,
    );
    expect(await generator.draft(id)).toMatchObject({
      title: 'New',
      onePage: { bet: { to: 60 } },
      miniPrd: mini,
    });
    const since = new Date(Date.now() - 60_000);
    const ask = async (body: string) =>
      shelf.ask(id, user, body, since) as Promise<{ id: string }>;
    const asked = await ask('Why?');
    expect(await ask('And?')).toBe('busy');
    await shelf.answer(asked.id, 'Because.');
    expect(
      (await shelf.talk(id)).map((t) => [t.kind, t.body, t.status, t.reply]),
    ).toEqual(
      expect.arrayContaining([
        ['edit', 'Changed title, the bet.', 'done', null],
        ['question', 'Why?', 'done', 'Because.'],
      ]),
    );
    // Cut short by a deploy: it reads as failed, not as working for ever.
    const { id: cut } = await ask('Lost?');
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
    await q.query(
      `INSERT INTO "product_hub_draft_talk" ("draftId", "userId", "kind", "body", "status")
       SELECT $1, $2, 'question', 'x', 'done' FROM generate_series(1, 40)`,
      [id, user],
    );
    expect(await ask('One more?')).toBe('day_done');
  });

  it('says why one sent back is not on the shelf again', async () => {
    const at = async (state: string, dropReason: string | null) => {
      const id = await draft(state, page);
      await q.query(
        `UPDATE "product_hub_generated_drafts"
            SET "againComment" = 'c', "dropReason" = $2, "updatedAt" = now() WHERE "id" = $1`,
        [id, dropReason],
      );
      return id;
    };
    const ids = [
      await at('waiting', 'x'),
      await at('lapsed', null),
      await at('lapsed', 'stopped:not_a_problem:q1:'),
      await at('dropped', 'It has no source.'),
    ];
    const out = await shelf.fellOut(new Date(Date.now() - 60_000));
    expect(
      ids.map((id) => {
        const f = out.find((x) => x.id === id)!;
        return [f.waiting, f.reason];
      }),
    ).toEqual([
      [true, null],
      [false, 'Nobody could answer the question it needed.'],
      [false, 'Someone said it is not a problem.'],
      [false, 'It has no source.'],
    ]);
  });

  it('a run ally-ai never took costs the day and the idea nothing', async () => {
    const id = await draft('candidate', null);
    const day = new Date(Date.now() - 86_400_000);
    const before = await shelf.writesSince(day);
    const runs: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await run('candidate');
      runs.push(r);
      await q.query(
        `UPDATE "product_hub_generation_runs"
            SET "status" = 'failed', "stopReason" = $3, "startedAt" = now() - interval '2 hours',
                "inputRefs" = jsonb_build_object('candidates', jsonb_build_array($2::text))
          WHERE "id" = $1`,
        [r, id, i < 3 ? 'start_failed' : 'error'],
      );
    }
    expect(await shelf.writesSince(day)).toBe(before + 1);
    const take = (r: string) =>
      q.query(
        `UPDATE "product_hub_generated_drafts" SET "reaction" = 'up', "draftRunId" = $2 WHERE "id" = $1`,
        [id, r],
      );
    await take(runs[0]);
    await generator.releaseRun(runs[0]);
    expect(
      (await row('product_hub_generated_drafts', id)).draftRunId,
    ).toBeNull();
    // One real try of three: it goes back in line, not out.
    await take(runs[3]);
    await generator.putBackStranded(3, 'gone');
    expect(await row('product_hub_generated_drafts', id)).toMatchObject({
      state: 'candidate',
      draftRunId: null,
    });
  });

  it('starts no run while another is going', async () => {
    await q.query(
      `UPDATE "product_hub_generation_runs" SET "status" = 'failed' WHERE "status" = 'running'`,
    );
    const start = (status: 'running' | 'skipped') =>
      generator.insertRun({
        trigger: 'candidate',
        scheduledFor: null,
        requestedBy: user,
        settings: {},
        status,
        capUsd: 1.5,
        maxDrafts: 1,
        inputCounts: {},
        inputRefs: {},
      });
    expect(await start('running')).toMatchObject({ status: 'running' });
    expect(await start('running')).toBeNull();
    expect(await start('skipped')).toMatchObject({ status: 'skipped' });
  });

  it('counts what waits: people’s own, unwritten problems, and the day’s writing', async () => {
    const [people, before, writes] = [
      await shelf.peopleWaiting(),
      await shelf.backlog(),
      await shelf.writesSince(new Date(Date.now() - 60_000)),
    ];
    await draft('candidate', null);
    const led = await draft('candidate', null);
    // 01-01: only what was chosen for a goal counts.
    await q.query(
      `UPDATE "product_hub_generated_drafts" SET "card" = '{"opportunity":{}}' WHERE "id" = $1`,
      [led],
    );
    await run('candidate');
    expect(await shelf.peopleWaiting()).toBe(people);
    expect(await shelf.backlog()).toBe(before + 1);
    const minute = new Date(Date.now() - 60_000);
    expect(await shelf.writesSince(minute)).toBe(writes + 1);
    // A run of several is from before sessions: it takes nothing from the day.
    const several = await run('candidate');
    await q.query(
      `UPDATE "product_hub_generation_runs" SET "inputCounts" = '{"candidates": 5}' WHERE "id" = $1`,
      [several],
    );
    expect(await shelf.writesSince(minute)).toBe(writes + 1);
  });

  it('keeps ten waiting, and more only on the day someone asked', async () => {
    expect(await shelf.places('2026-12-30')).toBe(10);
    await shelf.askForPlaces('2026-12-30', 15);
    expect(await shelf.places('2026-12-30')).toBe(15);
    expect(await shelf.places('2026-12-31')).toBe(10);
    await shelf.askForPlaces('2026-12-31', 500);
    expect(await shelf.places('2026-12-31')).toBe(50);
  });
});
