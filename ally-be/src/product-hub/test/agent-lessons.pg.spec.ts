import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { lessonChanges, withLessons } from '../generator/agent-lessons.rules';
import { AgentLessonsStore } from '../generator/agent-lessons.store';
import { GeneratorStore } from '../generator/generator.store';
import type { NewLesson } from '../generator/lessons.port';

/**
 * 12-25, against real Postgres: the lessons' and the overrule counts' raw SQL, in one transaction
 * that is rolled back. Runs only when `PRODUCT_HUB_TEST_DB` names a migrated database.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Hub agent lessons, in Postgres (12-25)', () => {
  let ds: DataSource;
  let qr: QueryRunner;
  let store: AgentLessonsStore;
  let user: number;
  let runId: string;
  const learn = (s: AgentLessonsStore, ...lessons: NewLesson[]) =>
    s.update((active, removed) => withLessons(active, removed, lessons));

  const draft = async (state: string, title: string, doubts: string[]) =>
    (
      await qr.query(
        `INSERT INTO "product_hub_generated_drafts"
           ("runId", "themeKey", "title", "summary", "state", "doubts")
         VALUES ($1, 'pg-lessons', $2, '', $3, $4::jsonb) RETURNING "id"`,
        [
          runId,
          title,
          state,
          JSON.stringify(doubts.map((check) => ({ check, text: 'x' }))),
        ],
      )
    )[0].id as string;
  const decide = (
    draftId: string,
    round: number,
    status: string,
    by: number | null = user,
  ) =>
    qr.query(
      `INSERT INTO "product_hub_owner_decisions"
         ("origin", "generatedDraftId", "round", "submittedAt", "status", "decidedBy", "decidedAt")
       VALUES ('agent', $1, $2::int, now(), $3, $4, now() + $2::int * interval '1 minute')`,
      [draftId, round, status, by],
    );

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    qr = ds.createQueryRunner();
    await qr.startTransaction();
    [{ user }] = await qr.query(`SELECT min(id)::int AS user FROM users`);
    await qr.query(`DELETE FROM "product_hub_agent_lessons"`);
    await qr.query(
      `UPDATE "product_hub_generated_drafts" SET "doubts" = '[]'::jsonb`,
    );
    [{ id: runId }] = await qr.query(
      `INSERT INTO "product_hub_generation_runs"
         ("trigger", "status", "capUsd", "maxDrafts", "inputCounts", "inputRefs", "settings", "finishedAt")
       VALUES ('manual', 'finished', 0, 0, '{}', '{}', '{}', now()) RETURNING "id"`,
    );
    store = new AgentLessonsStore({
      query: (sql: string, params?: unknown[]) => qr.query(sql, params),
      transaction: (fn: (m: unknown) => unknown) => fn(qr.manager),
    } as never);
  }, 60_000);

  afterAll(async () => {
    if (qr?.isTransactionActive) await qr.rollbackTransaction();
    await qr?.release();
    if (ds?.isInitialized) await ds.destroy();
  });

  it('learns, replaces, removes for good, and records the removal in the history', async () => {
    const about = await draft('rejected', 'A clearer first screen', []);
    expect(
      await learn(
        store,
        { text: 'Name the exact screen first.', from: 'check' },
        { text: 'Quote the note behind it.', from: 'rejected', draftId: about },
        {
          text: 'Give one number for how often.',
          from: 'edited',
          draftId: '00000000-0000-4000-8000-000000000000',
        },
      ),
    ).toBe(3);
    const active = await store.active();
    expect(active.map((l) => [l.text, l.from, l.about])).toEqual([
      ['Give one number for how often.', 'edited', null],
      ['Quote the note behind it.', 'rejected', 'A clearer first screen'],
      ['Name the exact screen first.', 'check', null],
    ]);
    expect(typeof active[0].createdAt).toBe('string');

    const merged = 'Open with the exact screen and one real quote.';
    expect(
      await learn(store, {
        text: merged,
        from: 'answered',
        replaces: [active[1].id, active[2].id],
      }),
    ).toBe(1);
    expect((await store.active()).map((l) => l.text)).toEqual([
      merged,
      'Give one number for how often.',
    ]);

    const id = (await store.active())[0].id;
    expect(await store.remove(id, user)).toBe(true);
    expect(await store.remove(id, user)).toBe(true);
    // One a run replaced meanwhile can still be removed.
    expect(await store.remove(active[2].id, user)).toBe(true);
    expect(
      await store.remove('00000000-0000-4000-8000-000000000000', user),
    ).toBe(false);
    expect((await store.removedTexts(50)).sort()).toEqual([
      'Name the exact screen first.',
      merged,
    ]);
    expect(await learn(store, { text: merged, from: 'rejected' })).toBe(0);
    const audit = await qr.query(
      `SELECT "area", "action", "detail", "actorUserId" FROM "product_hub_settings_audit"
        WHERE "targetId" = $1`,
      [id],
    );
    expect(audit).toEqual([
      {
        area: 'general',
        action: 'hub_agent',
        detail: { before: { lesson: merged }, after: { lesson: null } },
        actorUserId: user,
      },
    ]);
  });

  it('changes, shows and undoes what the agent made of the list', async () => {
    await qr.query(`DELETE FROM "product_hub_agent_lessons"`);
    const at = new Date('2026-12-25T00:00:00Z');
    const [ONE, TWO, THREE] = [
      'Name the exact screen first.',
      'Quote the note behind it.',
      'Give one number for how often.',
    ];
    await learn(
      store,
      { text: ONE, from: 'check' },
      { text: TWO, from: 'rejected' },
      { text: THREE, from: 'edited' },
    );
    const ids = async () =>
      new Map((await store.active()).map((l) => [l.text, l.id]));
    const first = await ids();
    const id = (t: string) => first.get(t)!;
    const merged = 'Open with the screen and one real quote.';
    const none = { count: 0, of: 0 };
    expect(
      await store.care(
        [
          { ids: [id(ONE), id(TWO)], kind: 'same', text: merged, ...none },
          { ids: [id(THREE)], kind: 'against', text: null, count: 2, of: 3 },
          { ids: [runId], kind: 'against', text: null, ...none },
        ],
        [id(THREE)],
        at,
      ),
    ).toBe(2);
    const [now] = await store.active();
    // A person's word goes on as a person's.
    expect(now).toMatchObject({
      text: merged,
      from: 'rejected',
      pinned: false,
    });
    expect((await store.removedTexts(50)).sort()).toEqual([THREE]);
    const changes = lessonChanges(await store.changed(60));
    expect(changes).toHaveLength(2);
    const same = changes.find((c) => c.kind === 'same')!;
    expect(same).toMatchObject({ now: merged, canUndo: true });
    expect(same.was.sort()).toEqual([ONE, TWO].sort());
    expect(changes.find((c) => c.kind === 'against')).toMatchObject({
      was: [THREE],
      now: null,
      count: 2,
      of: 3,
    });

    // Undone: both are back, pinned, and the merged words are never learned again.
    expect(await store.restore(same.id, user)).toBe('done');
    expect(await store.restore(same.id, user)).toBe('missing');
    const back = await store.active();
    expect(back.map((l) => [l.text, l.pinned])).toEqual([
      [TWO, true],
      [ONE, true],
    ]);
    expect(await store.removedTexts(50)).toContain(merged);
    expect(
      await store.care(
        [{ ids: [id(TWO)], kind: 'again', text: 'Quote it.', ...none }],
        [id(TWO)],
        at,
      ),
    ).toBe(0);
    expect((await store.active())[0].lookedAt).toBe(at.toISOString());

    // While learning, a newer one shows as a change too; once that one goes, no undo.
    await learn(store, { text: 'Say who it is for.', from: 'check' });
    const who = (await ids()).get('Say who it is for.')!;
    await learn(store, {
      text: 'Say who has it and who does not.',
      from: 'edited',
      replaces: [who],
    });
    const newer = (await store.changed(60)).find((c) => c.id === who)!;
    expect(newer.change.kind).toBe('newer');
    await store.remove(newer.replacedById!, user);
    expect(await store.restore(who, user)).toBe('moved');

    // No room to bring one back.
    await qr.query(
      `INSERT INTO "product_hub_agent_lessons" ("text", "source")
       SELECT 'Filler ' || i, 'check' FROM generate_series(1, 8) i`,
    );
    expect(await store.restore(id(THREE), user)).toBe('full');
    const audit = await qr.query(
      `SELECT "detail" FROM "product_hub_settings_audit" WHERE "targetId" = $1`,
      [same.id],
    );
    expect(audit[0].detail.after.lessonBack).toContain(ONE);
  });

  it('reads what people made of the proposals written with a lesson', async () => {
    const [A, B] = ['a', 'b'].map(
      (c) => `${c.repeat(8)}-0000-4000-8000-000000000000`,
    );
    const written = async (
      title: string,
      state: string,
      by?: number | null,
    ) => {
      const d = await draft(state, title, []);
      await qr.query(
        `UPDATE "product_hub_generated_drafts" SET "lessonIds" = $2::uuid[] WHERE "id" = $1`,
        [d, [A]],
      );
      await decide(d, 1, state, by);
      return d;
    };
    const no = await written('Too long a story', 'rejected');
    await qr.query(
      `UPDATE "product_hub_owner_decisions" SET "feedback" = 'Too long'
        WHERE "generatedDraftId" = $1`,
      [no],
    );
    await written('Fine as it was', 'accepted');
    await written('[TEST] idea', 'rejected');
    await written('By nobody at all', 'accepted', null);
    const generator = new GeneratorStore({
      query: (sql: string, params?: unknown[]) => qr.query(sql, params),
    } as never);
    const got = await generator.lessonOutcomes([A, B], 10);
    expect(got.map((o) => [o.lessonIds, o.feedback, o.edited])).toEqual(
      expect.arrayContaining([
        [[A], 'Too long', []],
        [[A], '', []],
      ]),
    );
    expect(got).toHaveLength(2);
    expect(await generator.lessonOutcomes([B], 10)).toEqual([]);
  });

  it('sorts proposals into accepted, edited, rejected and waiting, tests left out', async () => {
    const L = 'c'.repeat(8) + '-0000-4000-8000-000000000000';
    const mark = async (state: string, title: string, feedback?: string) => {
      const d = await draft(state, title, []);
      await qr.query(
        `UPDATE "product_hub_generated_drafts"
            SET "lessonIds" = $2::uuid[], "prd" = '{"problem":"Slow setup"}'::jsonb WHERE "id" = $1`,
        [d, [L]],
      );
      if (state !== 'with_owner') await decide(d, 1, state);
      if (feedback)
        await qr.query(
          `UPDATE "product_hub_owner_decisions" SET "feedback" = $2 WHERE "generatedDraftId" = $1`,
          [d, feedback],
        );
      return d;
    };
    const edits = async (d: string, code: string, bodies: object[]) => {
      const [{ id: idea }] = await qr.query(
        `INSERT INTO "product_hub_ideas" ("kind", "words", "source", "title", "ownerUserId")
         VALUES ('idea', 'x', 'typed', 'x', $1) RETURNING "id"`,
        [user],
      );
      const [{ id: opp }] = await qr.query(
        `INSERT INTO "product_hub_opportunities" ("code", "ideaId") VALUES ($1, $2) RETURNING "id"`,
        [code, idea],
      );
      await qr.query(
        `UPDATE "product_hub_generated_drafts" SET "opportunityId" = $2 WHERE "id" = $1`,
        [d, opp],
      );
      for (const [i, body] of bodies.entries())
        await qr.query(
          `INSERT INTO "product_hub_prd_versions" ("ideaId", "version", "status", "trigger", "body")
           VALUES ($1, $2, 'written', 'edited', $3::jsonb)`,
          [idea, i + 1, JSON.stringify({ edits: body })],
        );
    };
    await edits(await mark('accepted', 'As it was'), 'OPP-9998', [
      { problem: { markdown: 'Slow setup', userId: 0 } },
    ]);
    // Changed by a person, then the PRD was written again without it.
    await edits(await mark('accepted', 'Changed'), 'OPP-9999', [
      { problem: { markdown: 'Setup takes a day', userId: user } },
      {},
    ]);
    await mark('rejected', 'Said no', 'Test the wording with users first');
    await mark('with_owner', 'Still waiting');
    await mark('rejected', 'Trying it out', 'Test opportunity');
    await mark('rejected', 'Trying it out too', '[TEST] not real');
    await mark('with_owner', '[TEST] idea');
    const got = (await store.results()).filter((p) => p.lessonIds[0] === L);
    expect(got.map((p) => [p.result, !!p.decidedAt]).sort()).toEqual([
      ['accepted', true],
      ['edited', true],
      ['rejected', true],
      ['waiting', false],
    ]);
  });

  it('counts a draft once a check, by its latest decision by a person, tests left out', async () => {
    for (let i = 0; i < 2; i++)
      await decide(
        await draft('accepted', `Kept ${i}`, ['overlap', 'overlap']),
        1,
        'accepted',
      );
    const again = await draft('rejected', 'Sent twice', ['overlap', 'sources']);
    await decide(again, 1, 'accepted');
    await decide(again, 2, 'rejected');
    // Left out: a test title, a test note, nobody's decision, one still waiting.
    await decide(
      await draft('accepted', '[TEST] title', ['overlap']),
      1,
      'accepted',
    );
    const onTestNote = await draft('accepted', 'On a test note', ['overlap']);
    const [{ id: noteId }] = await qr.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body")
       VALUES ('person', $1, '[TEST] a note') RETURNING "id"`,
      [user],
    );
    await qr.query(
      `INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef", "noteId")
       VALUES ($1, 's1', 'notes', 'note:x', $2)`,
      [onTestNote, noteId],
    );
    await decide(onTestNote, 1, 'accepted');
    await decide(
      await draft('accepted', 'By nobody', ['overlap']),
      1,
      'accepted',
      null,
    );
    await draft('with_owner', 'Waiting', ['overlap']);

    expect(await store.overrules(3)).toEqual([
      { check: 'overlap', accepted: 2, rejected: 1 },
    ]);
    expect((await store.overrules(1)).map((o) => o.check).sort()).toEqual([
      'overlap',
      'sources',
    ]);
  });
});

describePg('two runs learning at once', () => {
  it('save the same lesson once', async () => {
    const ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    const text = 'Zebra lanterns marking parallel quokka meadows.';
    try {
      const store = new AgentLessonsStore(ds);
      const run = () =>
        store.update((active) =>
          active.some((l) => l.text === text)
            ? active
            : [...active, { id: null, text, from: 'check' }],
        );
      const saved = await Promise.all([run(), run(), run()]);
      expect(saved.sort()).toEqual([0, 0, 1]);
    } finally {
      await ds.query(
        `DELETE FROM "product_hub_agent_lessons" WHERE "text" = $1`,
        [text],
      );
      await ds.destroy();
    }
  }, 60_000);
});
