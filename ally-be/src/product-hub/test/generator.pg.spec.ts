import { randomUUID } from 'crypto';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { DraftQuestion } from '../generator/generator.store';
import { GeneratorStore } from '../generator/generator.store';
import { LearningStore } from '../generator/learning.store';
import type { GateDraft } from '../generator/generator.rules';

/**
 * Chunk 13g, against real Postgres: the generator's raw SQL (camelCase columns, the weekly
 * partial unique index, CHECKs, the advisory lock, the `agent` owner decision and the accepted
 * Opportunity). Rows it commits are deleted afterwards; the Opportunity write is rolled back.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * migration with at least one user, and is skipped otherwise (as in CI).
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

class Rollback extends Error {}

describePg('Hub agent generator store, in Postgres (chunk 13g)', () => {
  let ds: DataSource;
  let store: GeneratorStore;
  let user: number;
  const runs: string[] = [];
  const draftIds: string[] = [];
  const pmCard = randomUUID();
  const candCard = randomUUID();
  // A week far ahead, so it never meets a real scheduled run.
  const week = '2099-01-05';

  const draft = (themeKey: string): GateDraft => ({
    themeKey,
    title: `[TEST] ${themeKey}`,
    summary: 'A test draft. It cites one note.',
    prd: {
      summary: 's',
      problem: 'p',
      users: 'u',
      goal: 'g',
      scope: 'sc',
      success: 'su',
      evidence: 'e',
      openQuestions: 'o',
    },
    signals: [
      {
        ref: 's1',
        source: 'web',
        sourceRef: 'web:https://example.org',
        noteId: null,
        seenAt: null,
        quote: 'q',
      },
      {
        // 12-18: a packed signal's ref is `sig:` + its source ref, past 60 characters.
        ref: `sig:draft_answer:${'a'.repeat(36)}:${'b'.repeat(36)}`,
        source: 'draft_answers',
        sourceRef: `draft_answer:${'a'.repeat(36)}:${'b'.repeat(36)}`,
        noteId: null,
        seenAt: null,
        quote: 'q',
      },
      {
        ref: 's2',
        source: 'bug_hunter',
        sourceRef: 'bug_finding:x',
        noteId: null,
        seenAt: null,
        quote: null,
      },
    ],
    claims: [{ section: 'problem', text: 'p', signalRefs: ['s1'] }],
    questions: [],
    reviewer: {
      supported: true,
      notDuplicate: true,
      fitsStrategy: true,
      notes: '',
    },
    exploration: false,
  });
  const question = (holder: number): DraftQuestion => ({
    id: randomUUID(),
    text: 'Which step?',
    proposedAnswers: ['A', 'B'],
    recipients: [{ userId: holder, why: 'author' }],
    holders: [holder],
    status: 'asked',
    answer: null,
    passes: [],
    askedAt: new Date().toISOString(),
  });

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    store = new GeneratorStore(ds);
  }, 60_000);

  afterAll(async () => {
    if (draftIds.length)
      await ds.query(
        `DELETE FROM "product_hub_owner_decisions" WHERE "generatedDraftId" = ANY($1)`,
        [draftIds],
      );
    if (runs.length)
      await ds.query(
        `DELETE FROM "product_hub_generation_runs" WHERE "id" = ANY($1)`,
        [runs],
      );
    await ds.query(
      `DELETE FROM "product_hub_notes" WHERE "sourceRef" = ANY($1)`,
      [[`pm_card:${pmCard}`, `pm_card:${candCard}`]],
    );
    if (ds?.isInitialized) await ds.destroy();
  });

  it('01-01: after a plan, only what it chose for a goal is picked, newest plan first', async () => {
    const started = async (report: object | null) => {
      const r = await store.insertRun({
        trigger: 'manual',
        scheduledFor: null,
        requestedBy: user,
        status: 'running',
        capUsd: 1,
        maxDrafts: 1,
        inputCounts: {},
        inputRefs: { mode: 'candidates' },
        settings: {},
      });
      runs.push(r!.id);
      await store.finishRun(r!.id, {
        status: 'finished',
        stopReason: 'candidates_written',
        report: report as Record<string, unknown> | null,
      });
      return r!.id;
    };
    const plan = (challenge: string) => ({ plan: { strategy: { challenge } } });
    const first = await started(plan('first'));
    const second = await started(plan('second'));
    // A run with no plan doesn't hide the last one.
    await started({ themes: [] });
    try {
      expect(await store.lastPlan()).toEqual(plan('second').plan);
      const cand = (themeKey: string, score: number, led: boolean) => ({
        themeKey,
        title: `[TEST] ${themeKey}`,
        problem: 'A test problem.',
        why: 'Why it matters.',
        size: 'Small',
        evidence: '1 fact',
        labels: [],
        bucket: 'lane' as const,
        laneId: null,
        score,
        signals: [],
        ...(led ? { opportunity: { measureId: 'm' } as never } : {}),
      });
      const write = (run: string, cards: ReturnType<typeof cand>[]) =>
        store.transaction((m) =>
          store.insertCandidates(m, run, cards, new Map()),
        );
      const [old] = await write(first, [cand('pg-old-plan', 1, true)]);
      const [top, next, noted] = await write(second, [
        cand('pg-plan-1', 1, true),
        cand('pg-plan-2', 0.99, true),
        cand('pg-from-notes', 1e9, false),
      ]);
      const picked = async () =>
        (await store.likedToDraft(200)).map((d) => d.id);
      await store.pickStrongest(1);
      expect(await picked()).toContain(top.draftId);
      expect(await picked()).not.toContain(next.draftId);
      await store.pickStrongest(200);
      expect(await picked()).toEqual(
        expect.arrayContaining([next.draftId, old.draftId]),
      );
      expect(await picked()).not.toContain(noted.draftId);
      await ds.query(
        `UPDATE "product_hub_generated_drafts" SET "state" = 'dropped', "dropReason" = 'it is a bug'
          WHERE "id" = $1`,
        [next.draftId],
      );
      // The page: the work of this plan alone, strongest first, without what it replaced.
      const now = await store.planNow();
      expect(now!.plan).toEqual(plan('second').plan);
      expect(now!.work.map((w) => [w.id, w.state, w.measureId])).toEqual([
        [top.draftId, expect.any(String), 'm'],
        [next.draftId, 'dropped', 'm'],
      ]);
      const tried = await store.tried(50);
      expect(tried[0]).toEqual({
        title: '[TEST] pg-plan-2',
        state: 'dropped',
        measureId: 'm',
        why: 'it is a bug',
      });
      expect(tried.map((t) => t.title)).not.toContain('[TEST] pg-plan-1');
      expect((await store.draft(top.draftId))!.card).toMatchObject({
        opportunity: { measureId: 'm' },
      });
    } finally {
      const made = runs.splice(-3);
      await ds.query(
        `DELETE FROM "product_hub_generated_drafts" WHERE "runId" = ANY($1)`,
        [made],
      );
      await ds.query(
        `DELETE FROM "product_hub_generation_runs" WHERE "id" = ANY($1)`,
        [made],
      );
    }
  });

  it('pieces 8-9: candidates are written, reacted to once, taken by one run, drafted in place, and a 👎 is feedback', async () => {
    const run = await store.insertRun({
      trigger: 'candidate',
      scheduledFor: null,
      requestedBy: user,
      status: 'running',
      capUsd: 1,
      maxDrafts: 1,
      inputCounts: {},
      inputRefs: { mode: 'candidates', laneIds: ['b1'] },
      settings: {},
    });
    runs.push(run!.id);
    await store.insertPmNote(candCard, '[TEST] a note for candidates');
    const [{ id: note }] = await ds.query(
      `SELECT "id" FROM "product_hub_notes" WHERE "sourceRef" = $1`,
      [`pm_card:${candCard}`],
    );
    try {
      const cand = (themeKey: string) => ({
        themeKey,
        title: `[TEST] ${themeKey}`,
        problem: 'A test problem.',
        why: 'Why it matters.',
        size: 'Small',
        evidence: '1 note from 1 person',
        labels: ['Outside current strategy'],
        bucket: 'emerging' as const,
        laneId: null,
        score: 1.5,
        signals: [
          {
            ref: 's1',
            source: 'notes' as const,
            sourceRef: `note:${note}`,
            noteId: note,
            seenAt: null,
            quote: 'q',
          },
        ],
      });
      const written = await store.transaction((m) =>
        store.insertCandidates(
          m,
          run!.id,
          [cand('pg-up'), cand('pg-down')],
          new Map([[note, user]]),
        ),
      );
      draftIds.push(...written.map((w) => w.draftId));
      const [up, down] = written.map((w) => w.draftId);
      const open = await store.openCandidates(100);
      const row = open.find((d) => d.id === up)!;
      expect(row).toMatchObject({
        state: 'candidate',
        bucket: 'emerging',
        reaction: null,
        card: expect.objectContaining({ why: 'Why it matters.', score: 1.5 }),
      });
      const [sig] = await store.signals(up);
      expect(sig).toMatchObject({ authorUserId: user, notePlan: false });
      await ds.query(
        `UPDATE "product_hub_notes" SET "input" = 'plan' WHERE "id" = $1`,
        [note],
      );
      expect((await store.signals(up))[0].notePlan).toBe(true);
      await ds.query(
        `UPDATE "product_hub_notes" SET "input" = 'typed' WHERE "id" = $1`,
        [note],
      );

      // 12-22: only the named, still-unanswered cards lapse (in the run's transaction).
      const [extra] = (
        await store.transaction((m) =>
          store.insertCandidates(
            m,
            run!.id,
            [cand('pg-extra')],
            new Map([[note, user]]),
          ),
        )
      ).map((w) => w.draftId);
      draftIds.push(extra);
      expect(
        await store.transaction((m) => store.lapseCandidates(m, [extra])),
      ).toBe(1);
      expect(
        await store.transaction((m) => store.lapseCandidates(m, [extra])),
      ).toBe(0);
      expect((await store.openCandidates(100)).map((x) => x.id)).toEqual(
        expect.arrayContaining([up, down]),
      );

      // 12-28: a fresher card on the theme keeps the note behind the one it replaced, once.
      const [fresh] = (
        await store.transaction((m) =>
          store.insertCandidates(
            m,
            run!.id,
            [{ ...cand('pg-extra'), signals: [] }],
            new Map(),
          ),
        )
      ).map((w) => w.draftId);
      draftIds.push(fresh);
      for (let i = 0; i < 2; i++)
        await store.transaction((m) => store.keepNotes(m, [fresh], [extra]));
      expect(await store.signals(fresh)).toEqual([
        expect.objectContaining({ noteId: note, authorUserId: user }),
      ]);
      // Another theme's card gets nothing from it.
      const before = (await store.signals(up)).length;
      await store.transaction((m) => store.keepNotes(m, [up], [extra]));
      expect(await store.signals(up)).toHaveLength(before);

      expect(
        await store.react(up, {
          reaction: 'up',
          reason: null,
          note: null,
          userId: user,
        }),
      ).toMatchObject({ reaction: 'up', state: 'candidate' });
      // Once only.
      expect(
        await store.react(up, {
          reaction: 'down',
          reason: 'too_small',
          note: null,
          userId: user,
        }),
      ).toBeNull();
      await store.react(down, {
        reaction: 'down',
        reason: 'too_small',
        note: 'Fold it in',
        userId: user,
      });
      const declined = await store.declinedSince(
        new Date(Date.now() - 60_000),
        50,
      );
      expect(declined.find((d) => d.id === down)).toMatchObject({
        reason: 'too_small',
        note: 'Fold it in',
      });

      expect((await store.likedToDraft(50)).map((d) => d.id)).toContain(up);

      // 12-24 (one decision): the agent picks the best score itself; it is nobody's 👍.
      const learning = new LearningStore(ds);
      const since = new Date(Date.now() - 60_000);
      const decided = await learning.decisionsSince(since);
      const [picked] = (
        await store.transaction((m) =>
          store.insertCandidates(
            m,
            run!.id,
            // Far above any real card, so the pick below can only be this one.
            [{ ...cand('pg-top'), score: 1e9 }],
            new Map([[note, user]]),
          ),
        )
      ).map((w) => w.draftId);
      draftIds.push(picked);
      expect(await store.pickStrongest(0)).toBe(0);
      expect(await store.pickStrongest(1)).toBe(1);
      expect(await store.draft(picked)).toMatchObject({
        state: 'candidate',
        reaction: 'up',
        reactedBy: null,
      });
      expect(await learning.decisionsSince(since)).toBe(decided);
      expect(
        (await learning.decided(since)).map((d) => d.themeKey),
      ).not.toContain('pg-top');
      expect(await store.takeForRun([up, down], run!.id)).toEqual([up]);
      expect(await store.takeForRun([up], run!.id)).toEqual([]);
      // 12-25: its run is still going, so it isn't stranded.
      await store.putBackStranded(3, 'tried');
      expect((await store.draft(up))!.draftRunId).toBe(run!.id);
      const d = draft('pg-up');
      d.signals = [
        { ...cand('x').signals[0] },
        {
          ref: 's2',
          source: 'bug_hunter',
          sourceRef: 'bug_finding:x',
          noteId: null,
          seenAt: null,
          quote: null,
        },
      ];
      expect(
        await store.transaction((m) =>
          store.writeCandidateDraft(m, up, d, [question(user)]),
        ),
      ).toBe(true);
      const drafted = (await store.draft(up))!;
      expect(drafted).toMatchObject({ state: 'asking', reaction: 'up' });
      const sigs = await store.signals(up);
      expect(sigs.map((x) => x.ref).sort()).toEqual(['s1', 's2']);
      expect(sigs.find((x) => x.ref === 's1')!.authorUserId).toBe(user);
    } finally {
      await store.finishRun(run!.id, {
        status: 'finished',
        stopReason: 'drafts_written',
        report: {},
      });
    }
  });

  it('reads the Hub agent setting (an empty object by default)', async () => {
    expect(typeof (await store.settingsRaw())).toBe('object');
  });

  it('12-23: one new-notes run a day; a note is new until a finished run that read every note', async () => {
    const day = '2099-01-06';
    const base = {
      trigger: 'new_notes' as const,
      scheduledFor: day,
      requestedBy: null,
      capUsd: 1.5,
      maxDrafts: 3,
      inputCounts: {},
      inputRefs: {} as never,
      settings: {},
    };
    expect(await store.scheduledRunTaken('new_notes', day)).toBe(false);
    const run = await store.insertRun({ ...base, status: 'running' });
    runs.push(run!.id);
    expect(await store.insertRun({ ...base, status: 'running' })).toBeNull();
    expect(await store.scheduledRunTaken('new_notes', day)).toBe(true);
    expect(await store.scheduledRunTaken('schedule', day)).toBe(false);

    // Far ahead, so no real note or run is in the way.
    const since = new Date('2098-12-01T00:00:00Z');
    expect(await store.hasNewNotes(since)).toBe(false);
    const [note] = await ds.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "createdAt")
       VALUES ('person', $1, '[TEST] new note', '2099-01-06T03:00:00Z') RETURNING "id"`,
      [user],
    );
    const at = (status: string, trigger: string) =>
      ds.query(
        `UPDATE "product_hub_generation_runs"
            SET "startedAt" = '2099-01-06T04:00:00Z', "status" = $2, "trigger" = $3 WHERE "id" = $1`,
        [run!.id, status, trigger],
      );
    try {
      await at('failed', 'new_notes');
      expect(await store.hasNewNotes(since)).toBe(true);
      await at('finished', 'candidate');
      expect(await store.hasNewNotes(since)).toBe(true);
      await at('finished', 'new_notes');
      expect(await store.hasNewNotes(since)).toBe(false);
      // 12-28: a batch of old Roadmap ideas not read yet is work too, however old it is.
      const turn = (set: string) =>
        ds.query(`UPDATE "product_hub_notes" SET ${set} WHERE "id" = $1`, [
          note.id,
        ]);
      await turn(`"agentTurn" = 1`);
      expect(await store.hasNewNotes(since)).toBe(true);
      await turn(`"readByAgentAt" = now()`);
      expect(await store.hasNewNotes(since)).toBe(false);
      // A run that finishes keeps what it read; one cut off hands the batch back.
      const end = async (status: 'finished' | 'failed') => {
        await turn(`"readByAgentAt" = '2099-01-06T04:00:01Z'`);
        await at('running', 'new_notes');
        await store.finishRun(run!.id, { status, stopReason: 'test' });
        return store.hasNewNotes(since);
      };
      expect(await end('finished')).toBe(false);
      expect(await end('failed')).toBe(true);
    } finally {
      await ds.query(`DELETE FROM "product_hub_notes" WHERE "id" = $1`, [
        note.id,
      ]);
      await ds.query(
        `UPDATE "product_hub_generation_runs" SET "startedAt" = now() WHERE "id" = $1`,
        [run!.id],
      );
    }
  });

  it('12-25: one second look a day, and counts the drafts that reached the product owners', async () => {
    const row = {
      trigger: 'daily_min' as const,
      scheduledFor: '2099-01-08',
      requestedBy: null,
      capUsd: 1.5,
      maxDrafts: 3,
      inputCounts: {},
      inputRefs: {
        notes: [],
        decisionIds: [],
        opportunityCodes: [],
        people: [],
        open: [],
        rejected: [],
      },
      settings: {},
      status: 'skipped' as const,
      stopReason: 'budget',
    };
    const run = await store.insertRun(row);
    runs.push(run!.id);
    expect(await store.insertRun(row)).toBeNull();
    expect(await store.scheduledRunTaken('daily_min', '2099-01-08')).toBe(true);
    expect(await store.scheduledRunTaken('new_notes', '2099-01-08')).toBe(
      false,
    );
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts" WHERE "withOwnerAt" IS NOT NULL`,
    );
    expect(await store.sentSince(new Date(0))).toBe(n);
    expect(await store.sentSince(new Date('2099-01-01T00:00:00Z'))).toBe(0);
  });

  it('writes one scheduled run per week, reserves its cap, and finishes it once', async () => {
    const since = new Date(Date.now() - 1000);
    const base = {
      trigger: 'schedule' as const,
      scheduledFor: week,
      requestedBy: null,
      capUsd: 7.5,
      maxDrafts: 3,
      inputCounts: { notes: 1 },
      inputRefs: {
        notes: [],
        decisionIds: [],
        opportunityCodes: [],
        people: [user],
        open: [],
        rejected: [],
      },
      settings: { enabled: true },
    };
    const run = await store.insertRun({ ...base, status: 'running' });
    expect(run).toMatchObject({
      status: 'running',
      capUsd: 7.5,
      scheduledFor: week,
      seenRefs: [],
    });
    runs.push(run!.id);
    // The same week again is refused by the partial unique index.
    expect(
      await store.insertRun({
        ...base,
        status: 'skipped',
        stopReason: 'run_going',
      }),
    ).toBeNull();

    await store.addSeenRefs(run!.id, [
      'bug_finding:x',
      'web:https://example.org',
    ]);
    await store.addSeenRefs(run!.id, ['bug_finding:x']);
    await store.addToolSpend(run!.id, 0.04);
    const seen = await store.run(run!.id);
    expect(seen!.seenRefs.sort()).toEqual([
      'bug_finding:x',
      'web:https://example.org',
    ]);
    expect(seen!.toolSpendUsd).toBeCloseTo(0.04);
    expect((await store.runningRun())?.id).toBe(run!.id);
    expect(
      (await store.staleRuns(new Date(Date.now() + 60_000))).map((r) => r.id),
    ).toContain(run!.id);

    // Piece 12: the Opportunity case and the types the run sends (whatever Settings holds).
    const kase = await store.caseShape();
    const types = await store.ideaTypes();
    if (kase) {
      expect(kase.criteria.length).toBeGreaterThan(0);
      for (const c of kase.criteria)
        expect(c).toEqual({
          key: expect.any(String),
          label: expect.any(String),
          check: expect.any(String),
          required: expect.any(Boolean),
        });
    }
    for (const t of types)
      expect(t).toEqual({
        id: expect.any(String),
        key: expect.any(String),
        name: expect.any(String),
      });

    // Drafts: one asking with its signals, one dropped with its reason, in one transaction.
    const written = await store.transaction(async (m) => {
      const out = await store.insertDrafts(
        m,
        run!.id,
        [
          {
            draft: {
              ...draft('asks'),
              typeId: types[0]?.id ?? null,
              caseCriteriaSetId: kase?.criteriaSetId ?? null,
            },
            questions: [question(user)],
          },
        ],
        [{ themeKey: 'thin', title: null, reason: 'Below the evidence bar.' }],
      );
      expect(
        await store.finishRun(
          run!.id,
          {
            status: 'finished',
            stopReason: 'drafts_written',
            spendUsd: 1.5,
            report: { written: out },
          },
          m,
        ),
      ).toBe(true);
      return out;
    });
    draftIds.push(written[0].draftId);
    expect(await store.draft(written[0].draftId)).toMatchObject({
      typeId: types[0]?.id ?? null,
      caseCriteriaSetId: kase?.criteriaSetId ?? null,
    });
    expect(
      await store.finishRun(run!.id, {
        status: 'failed',
        stopReason: 'no_submit',
      }),
    ).toBe(false);
    // A finished run counts what it spent plus its tool spend.
    expect(await store.spentSince(since)).toBeCloseTo(1.54);

    const all = await store.draftsOfRun(run!.id);
    expect(all.map((d) => [d.themeKey, d.state, d.dropReason]).sort()).toEqual([
      ['asks', 'asking', null],
      ['thin', 'dropped', 'Below the evidence bar.'],
    ]);
    const id = written[0].draftId;
    expect(
      (await store.signals(id)).map((s) => [s.ref, s.source]).sort(),
    ).toEqual([
      ['s1', 'web'],
      ['s2', 'bug_hunter'],
      [`sig:draft_answer:${'a'.repeat(36)}:${'b'.repeat(36)}`, 'draft_answers'],
    ]);
    expect((await store.draft(id))!.signalMix).toEqual({
      web: 1,
      bug_hunter: 1,
      draft_answers: 1,
    });
    expect((await store.askingDrafts()).map((d) => d.id)).toContain(id);
    // Real SQL for "a question is still open", whoever the draft waits on.
    expect(Array.isArray(await store.draftsWithOpenQuestions())).toBe(true);

    // Questions change under the draft's lock.
    const answered = await store.withQuestions(id, async (d) => ({
      questions: d.questions.map((q) => ({
        ...q,
        status: 'answered' as const,
      })),
      out: d.questions.length,
    }));
    expect(answered).toBe(1);
    expect((await store.draft(id))!.questions[0].status).toBe('answered');

    // To the owners: once, with its `agent` decision row.
    expect(await store.sendToOwners(id)).toBe(true);
    expect(await store.sendToOwners(id)).toBe(false);
    const rows = await ds.query(
      `SELECT "origin", "round", "status" FROM "product_hub_owner_decisions" WHERE "generatedDraftId" = $1`,
      [id],
    );
    expect(rows).toEqual([{ origin: 'agent', round: 1, status: 'waiting' }]);
    expect((await store.draft(id))!.state).toBe('with_owner');

    // Accept writes an idea, the Opportunity and its first PRD version; rolled back here.
    await expect(
      store.transaction(async (m) => {
        const d = (await store.draft(id))!;
        const out = await store.writeOpportunity(m, {
          draft: d,
          decidedBy: user,
          leaderUserId: user,
        });
        expect(out.code).toMatch(/^OPP-/);
        const [opp] = await m.query(
          `SELECT "stageOverride", "leaderUserId" FROM "product_hub_opportunities" WHERE "id" = $1`,
          [out.opportunityId],
        );
        expect(opp).toEqual({ stageOverride: 'accepted', leaderUserId: user });
        const prd = await m.query(
          `SELECT "version", "label" FROM "product_hub_prd_versions" WHERE "ideaId" = $1`,
          [out.ideaId],
        );
        expect(prd).toEqual([
          { version: 1, label: 'Draft from the Hub agent' },
        ]);
        const marked = await store.markDecided(
          m,
          id,
          'accepted',
          out.opportunityId,
        );
        expect(marked).toMatchObject({
          state: 'accepted',
          opportunityId: out.opportunityId,
        });
        expect(await store.markDecided(m, id, 'rejected', null)).toBeNull();
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
    expect((await store.draft(id))!.state).toBe('with_owner');
  });

  it('copies a PM Agent filing once, and the packer and read tools run', async () => {
    expect(
      await store.insertPmNote(pmCard, '[TEST] PM Agent recommendation'),
    ).toBe(true);
    expect(await store.insertPmNote(pmCard, '[TEST] again')).toBe(false);
    await expect(store.pmFilingsToCopy(5)).resolves.toBeInstanceOf(Array);
    await expect(store.opportunities(5)).resolves.toBeInstanceOf(Array);
    await expect(store.people(5)).resolves.toBeInstanceOf(Array);
    expect((await store.names([user])).has(user)).toBe(true);
    const issues = await store.issueReports('login', 3);
    for (const i of issues) expect(i.sourceRef).toMatch(/^issue_report:/);
    await expect(store.pmFindings('', 3)).resolves.toBeInstanceOf(Array);
    expect(typeof (await store.openDraftCount())).toBe('number');
    await expect(store.runs(3)).resolves.toBeInstanceOf(Array);
  });

  it('12-25: a picked candidate whose run ended goes back in line, and is dropped after enough tries', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const [{ id }] = await m.query(
          `INSERT INTO "product_hub_generated_drafts" ("runId", "themeKey", "title", "summary", "state", "reaction")
           SELECT "id", 'pg-stranded', '[TEST] stranded', 's', 'candidate', 'up'
             FROM "product_hub_generation_runs" WHERE "id" = $1 RETURNING "id"`,
          [runs[0]],
        );
        const strand = async (minutesAgo: number) => {
          const [r] = await m.query(
            `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "startedAt", "inputRefs")
             VALUES ('candidate', 'failed', now() - make_interval(mins => $1), $2) RETURNING "id"`,
            [minutesAgo, { candidates: { [id]: 'pg-stranded' } }],
          );
          await m.query(
            `UPDATE "product_hub_generated_drafts" SET "draftRunId" = $2 WHERE "id" = $1`,
            [id, r.id],
          );
        };
        await strand(5);
        await s.putBackStranded(2, 'tried');
        // Not within the hour its run began.
        expect((await s.draft(id))!.draftRunId).not.toBeNull();
        await m.query(
          `UPDATE "product_hub_generation_runs" SET "startedAt" = now() - interval '2 hours'
            WHERE "inputRefs"->'candidates' ? $1::text`,
          [id],
        );
        await s.putBackStranded(2, 'tried');
        expect(await s.draft(id)).toMatchObject({
          state: 'candidate',
          draftRunId: null,
        });
        await strand(120);
        await s.putBackStranded(2, 'tried');
        expect(await s.draft(id)).toMatchObject({
          state: 'dropped',
          dropReason: 'tried',
        });
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('12-25: an idea waits for an answer, goes back in line with it, or is set aside', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const idea = async (themeKey: string, over: object = {}) => {
          const row = {
            state: 'candidate',
            reaction: 'up',
            questions: [],
            title: `Synthetic ${themeKey}`,
            ...over,
          };
          const [{ id }] = await m.query(
            `INSERT INTO "product_hub_generated_drafts"
               ("runId", "themeKey", "title", "summary", "state", "reaction", "reactedAt", "questions", "decidedAt")
             VALUES ($1, $2, $3, 's', $4, $5, now(), $6::jsonb, '2099-01-01') RETURNING "id"`,
            [
              runs[0],
              themeKey,
              row.title,
              row.state,
              row.reaction,
              JSON.stringify(row.questions),
            ],
          );
          return id as string;
        };
        const since = new Date('2098-01-01T00:00:00Z');
        const at = '2099-01-02T00:00:00.000Z';
        const q: DraftQuestion = {
          ...question(user),
          kind: 'evidence',
          given: [{ userId: user, at }],
        };
        const waiting = {
          kind: 'evidence' as const,
          understood: null,
          missing: 'Who else',
          unsure: [],
        };
        const { signals, claims, prd } = draft('pg-ask');
        const held = (draftId: string, over = {}) => ({
          draftId,
          title: 'Held',
          summary: '',
          prd: {},
          claims: [],
          signals: [],
          questions: [],
          waiting,
          ...over,
        });

        const id = await idea('pg-ask');
        await m.query(
          `UPDATE "product_hub_generated_drafts" SET "draftRunId" = $2 WHERE "id" = $1`,
          [id, runs[0]],
        );
        const before = await s.openDraftCount();
        expect(
          await s.holdCandidate(
            m,
            held(id, { summary: 'So far', prd, claims, signals }),
            [q],
            null,
          ),
        ).toBe(true);
        expect(await s.draft(id)).toMatchObject({
          state: 'waiting',
          title: 'Held',
          summary: 'So far',
          prd,
          claims,
          draftRunId: null,
          waiting: { ...waiting, since: expect.any(String) },
        });
        expect((await s.signals(id)).map((x) => x.ref).sort()).toEqual(
          signals.map((x) => x.ref).sort(),
        );
        // It waits, so it is no proposal and in nobody's line, but the next run knows of it.
        expect(await s.openDraftCount()).toBe(before);
        const line = async () => (await s.likedToDraft(1000)).map((d) => d.id);
        expect(await line()).not.toContain(id);
        expect((await s.opportunities(1000)).map((o) => o.id)).toContain(id);
        expect((await s.draftsWithOpenQuestions()).map((d) => d.id)).toContain(
          id,
        );
        await m.query(
          `UPDATE "product_hub_generated_drafts" SET "updatedAt" = $2 WHERE "id" = $1`,
          [id, at],
        );
        expect(await s.givenSince(since)).toEqual(new Map([[user, 1]]));

        const sooner = await idea('pg-sooner');
        const answered: DraftQuestion = {
          ...q,
          status: 'answered',
          answer: {
            text: 'Two more',
            chosen: null,
            userId: user,
            name: 'A',
            at,
          },
        };
        await s.withQuestions(id, async () => ({
          questions: [answered],
          move: 'candidate',
          out: null,
        }));
        expect(await s.draft(id)).toMatchObject({
          state: 'candidate',
          waiting: { missing: 'Who else', answeredAt: expect.any(String) },
        });
        // An answered idea goes first.
        const order = await line();
        expect(order.indexOf(id)).toBeLessThan(order.indexOf(sooner));

        // Asked again with nothing written: what was written stays.
        await s.holdCandidate(m, held(id), [answered], null);
        expect(await s.draft(id)).toMatchObject({ summary: 'So far', prd });
        await s.withQuestions(id, async () => ({ move: 'lapsed', out: null }));
        expect((await s.draft(id))!.state).toBe('lapsed');
        // Not waiting any more: nothing moves it.
        await s.withQuestions(id, async () => ({
          move: 'candidate',
          out: null,
        }));
        expect((await s.draft(id))!.state).toBe('lapsed');

        const back = await idea('pg-ask');
        expect(await s.earlierQuestions(back, 'pg-ask')).toEqual([answered]);
        expect(await s.earlierQuestions(id, 'pg-ask')).toEqual([]);

        await m.query(
          `UPDATE "product_hub_generated_drafts" SET "draftRunId" = $2 WHERE "id" = $1`,
          [back, runs[0]],
        );
        expect(await line()).not.toContain(back);
        await s.putBack(m, back);
        expect(await line()).toContain(back);
        await s.stopCandidate(m, back, 'stopped:not_a_problem:q1:');
        expect(await s.draft(back)).toMatchObject({
          state: 'lapsed',
          dropReason: 'stopped:not_a_problem:q1:',
        });

        const doubts = [{ check: 'sources' as const, text: 'One source' }];
        await s.writeCandidateDraft(
          m,
          sooner,
          { ...draft('pg-sooner'), doubts },
          [],
        );
        expect(await s.draft(sooner)).toMatchObject({
          state: 'asking',
          doubts,
          waiting: null,
        });
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('12-25: tries before an answer do not count against an idea', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const [{ id }] = await m.query(
          `INSERT INTO "product_hub_generated_drafts"
             ("runId", "themeKey", "title", "summary", "state", "reaction", "waiting")
           VALUES ($1, 'pg-tries', '[TEST] tries', 's', 'candidate', 'up',
                   jsonb_build_object('answeredAt', now() - interval '3 hours')) RETURNING "id"`,
          [runs[0]],
        );
        for (const hours of [5, 4, 2]) {
          const [r] = await m.query(
            `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "startedAt", "inputRefs")
             VALUES ('candidate', 'failed', now() - make_interval(hours => $1), $2) RETURNING "id"`,
            [hours, { candidates: { [id]: 'pg-tries' } }],
          );
          await m.query(
            `UPDATE "product_hub_generated_drafts" SET "draftRunId" = $2 WHERE "id" = $1`,
            [id, r.id],
          );
        }
        await s.putBackStranded(2, 'tried');
        expect(await s.draft(id)).toMatchObject({
          state: 'candidate',
          draftRunId: null,
        });
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('12-25: test decisions are told apart, and accepted proposals become examples with what people changed', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const add = async (title: string, state: string, over: object = {}) => {
          const x = { note: null, opp: null, ...over } as Record<string, any>;
          const [{ id }] = await m.query(
            `INSERT INTO "product_hub_generated_drafts"
               ("runId", "themeKey", "title", "summary", "state", "prd", "reactionNote", "opportunityId", "decidedAt")
             VALUES ($1, $2, $3, 's', $4, $5::jsonb, $6, $7, '2099-01-01') RETURNING "id"`,
            [
              runs[0],
              randomUUID().slice(0, 20),
              title,
              state,
              JSON.stringify(draft('x').prd),
              x.note,
              x.opp,
            ],
          );
          return id as string;
        };
        const fromNote = async (draftId: string, body: string) => {
          const card = randomUUID();
          await s.insertPmNote(card, body);
          await m.query(
            `INSERT INTO "product_hub_draft_signals" ("draftId", "ref", "source", "sourceRef", "noteId")
             SELECT $1::uuid, 's1', 'notes', 'note:x', "id" FROM "product_hub_notes" WHERE "sourceRef" = $2`,
            [draftId, `pm_card:${card}`],
          );
        };
        const real = await add('Real', 'declined');
        await fromNote(real, 'A real note');
        const byTitle = await add('[test] title', 'declined');
        const byReason = await add('Reason', 'declined', { note: 'x [TEST]' });
        const byNote = await add('Note', 'declined');
        await fromNote(byNote, 'Something [TEST]');
        const rejected = await add('[TEST] rejected', 'rejected');
        const [{ id: decision }] = await m.query(
          `INSERT INTO "product_hub_owner_decisions"
             ("origin", "generatedDraftId", "round", "status", "decidedBy", "decidedAt", "feedback")
           VALUES ('agent', $1, 1, 'rejected', $2, now(), 'Not now') RETURNING "id"`,
          [rejected, user],
        );
        expect(await s.testFeedback([])).toEqual(new Set());
        expect(
          await s.testFeedback([real, byTitle, byReason, byNote, decision]),
        ).toEqual(new Set([byTitle, byReason, byNote, decision]));

        await add('[TEST] accepted', 'accepted');
        await fromNote(await add('From a test note', 'accepted'), '[TEST] n');
        const [{ id: opp, ideaId }] = await m.query(
          `WITH i AS (
             INSERT INTO "product_hub_ideas" ("kind", "status", "words", "source", "title", "ownerUserId", "state")
             VALUES ('idea', 'new', 'w', 'typed', 'Example', $1, 'opportunity') RETURNING "id")
           INSERT INTO "product_hub_opportunities" ("ideaId", "code")
           SELECT "id", 'OPP-99902' FROM i RETURNING "id", "ideaId"`,
          [user],
        );
        await add('Example', 'accepted', { opp });
        await m.query(
          `INSERT INTO "product_hub_prd_versions" ("ideaId", "version", "status", "trigger", "body")
           VALUES ($1, 1, 'written', 'edited', $2::jsonb)`,
          [
            ideaId,
            JSON.stringify({
              edits: {
                problem: { markdown: 'A sharper problem', userId: user },
                scope: { markdown: 'sc', userId: user },
                goal: { markdown: 'By the agent', userId: 0 },
              },
            }),
          ],
        );
        const titles = (await s.acceptedExamples(50)).map((x) => x.title);
        expect(titles).toContain('Example');
        expect(titles).not.toContain('[TEST] accepted');
        expect(titles).not.toContain('From a test note');
        const got = (await s.acceptedExamples(50)).find(
          (x) => x.title === 'Example',
        )!;
        expect(got.prd.problem).toBe('p');
        expect(got.edited).toEqual([
          { section: 'problem', before: 'p', after: 'A sharper problem' },
        ]);
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('12-25: an Opportunity copied from the old Roadmap is sent with its stage there, and when it was released', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const [old] = await m.query(
          `SELECT o."code", r."id" FROM "product_hub_opportunities" o
             JOIN "product_hub_ideas" i ON i."id" = o."ideaId" AND i."archivedAt" IS NULL
             JOIN "roadmap_opportunities" r ON upper(r."code") = upper(o."code") AND r."deletedAt" IS NULL
            WHERE o."archivedAt" IS NULL LIMIT 1`,
        );
        if (old) {
          await m.query(
            `UPDATE "roadmap_opportunities" SET "stage" = 'released', "stageOverride" = NULL, "releasedAt" = NULL WHERE "id" = $1`,
            [old.id],
          );
          const sent = (await s.opportunities(5000)).find(
            (o) => o.code === old.code,
          );
          expect(sent).toMatchObject({ stage: 'released' });
          expect(sent!.releasedAt).toMatch(/^\d{4}-/);
        }
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('reads not-started Roadmap ideas, never a started or archived one, and a copied PM filing is no second finding', async () => {
    await expect(
      ds.transaction(async (m) => {
        const s = new GeneratorStore(m as unknown as DataSource);
        const ins = async (state: string, archived: boolean, words: string) =>
          (
            await m.query(
              `INSERT INTO "product_hub_ideas" ("kind", "status", "words", "title", "source", "ownerUserId", "state", "archivedAt", "createdAt")
               VALUES ('idea', 'new', $1, '[TEST] t', 'typed', $2, $3, $4, '1990-01-01') RETURNING "id"`,
              [words, user, state, archived ? new Date() : null],
            )
          )[0].id as string;
        const open = await ins('not_started', false, '[TEST] open idea');
        const started = await ins('opportunity', false, '[TEST] started idea');
        const archived = await ins('not_started', true, '[TEST] archived idea');
        const rows = await s.notStartedIdeas(5000);
        const ids = rows.map((r) => r.id);
        expect(ids).toContain(open);
        expect(ids).not.toContain(started);
        expect(ids).not.toContain(archived);
        expect(rows.find((r) => r.id === open)).toMatchObject({
          ownerUserId: user,
          words: '[TEST] open idea',
        });

        const card = randomUUID();
        await m.query(
          `INSERT INTO "pm_agent_cards" ("id", "kind", "category", "status", "versionHash", "title", "payload", "openedAt")
           VALUES ($1, 'recommendation', 'product', 'open', 'test', '[TEST] zqxfiling', '{"problem":"zqxfiling"}', now())`,
          [card],
        );
        const before = await s.pmFindings('zqxfiling', 5);
        expect(before.map((f) => f.sourceRef)).toContain(`pm_finding:${card}`);
        await s.insertPmNote(card, '[TEST] copied');
        const after = await s.pmFindings('zqxfiling', 5);
        expect(after.map((f) => f.sourceRef)).not.toContain(
          `pm_finding:${card}`,
        );
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });

  it('12-18 (piece 12): accepting a case draft makes an idea of its type with its case pinned, the answers as evidence, and locks the case when sources settle it', async () => {
    const kase = await store.caseShape();
    const types = await store.ideaTypes();
    const type = types.find((t) => t.key === 'feature') ?? types[0];
    if (!kase || !type || !draftIds.length) return; // a database with no Hub Settings
    const base = (await store.draft(draftIds[0]))!;
    const keys = kase.criteria.map((c) => c.key);
    const view = await store.caseView(kase.criteriaSetId, type.id);
    expect(view.typeName).toBe(type.name);
    expect(view.criteria.map((c) => c.key)).toEqual(keys);
    const d = {
      ...base,
      typeId: type.id,
      caseCriteriaSetId: kase.criteriaSetId,
      prd: Object.fromEntries(keys.map((k) => [k, `[TEST] answer ${k}`])),
      // Each answer cites the web signal and the Bug Hunter one: 2 sources, so met.
      claims: keys.map((k) => ({
        section: k,
        text: 'c',
        signalRefs: ['s1', 's2'],
      })),
    };
    await expect(
      store.transaction(async (m) => {
        const out = await store.writeOpportunity(m, {
          draft: d,
          decidedBy: user,
          leaderUserId: user,
        });
        expect(out.pinned).toBe(true);
        const [idea] = await m.query(
          `SELECT "typeId" FROM "product_hub_ideas" WHERE "id" = $1`,
          [out.ideaId],
        );
        expect(idea.typeId).toBe(type.id);
        const pieces = await m.query(
          `SELECT ip."id", ip."state", ip."criteriaSetId" FROM "product_hub_idea_pieces" ip
            WHERE ip."ideaId" = $1`,
          [out.ideaId],
        );
        // 12-23: the Hub agent's own checks only, whatever the type.
        expect(pieces).toHaveLength(1);
        const casePiece = pieces.find(
          (p: { criteriaSetId: string }) =>
            p.criteriaSetId === kase.criteriaSetId,
        );
        expect(casePiece.state).toBe('locked');
        const ev = await m.query(
          `SELECT "criterionKey", "kind", "grade", "recordedByCheck" FROM "product_hub_criterion_evidence"
            WHERE "ideaPieceId" = $1`,
          [casePiece.id],
        );
        expect(ev).toHaveLength(keys.length * 3); // the answer and its 2 sources
        expect(
          ev.every(
            (e: { grade: string; recordedByCheck: string }) =>
              e.grade === 'met' && e.recordedByCheck === 'hub_agent',
          ),
        ).toBe(true);
        const prd = await m.query(
          `SELECT "version" FROM "product_hub_prd_versions" WHERE "ideaId" = $1`,
          [out.ideaId],
        );
        expect(prd).toHaveLength(1);
        throw new Rollback();
      }),
    ).rejects.toMatchObject({ constructor: Rollback });
  });
});
