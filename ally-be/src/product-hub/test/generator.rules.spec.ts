import { randomUUID } from 'crypto';
import {
  HUB_AGENT_DEFAULTS,
  type HubAgentSettings,
} from '../generator/generator.constants';
import {
  checksNotMet,
  fitWaitingCards,
  gateDrafts,
  leftOutKind,
  neverJudged,
  onlyZeros,
  NOT_WRITTEN,
  hubAgentSettings,
  istMonthStart,
  patchHubAgentSettings,
  pmFilingNote,
  runBudget,
  runCapUsd,
  withinQuestions,
  dailyNotesDue,
  dailyRunCapUsd,
  planRunCapUsd,
  scheduledRunDue,
  sentenceCount,
  type GateContext,
  withOldIdeasInTurn,
} from '../generator/generator.rules';

/** Chunk 13g: the generator's pure rules (Settings › Hub agent, the IST schedule, the gate). */
describe('Hub agent rules (chunk 13g)', () => {
  it('12-31: tells an answer of nothing but zeros from one that counted something', () => {
    expect(onlyZeros(['n: 0, people: 0'])).toBe(true);
    expect(onlyZeros(['n: 0', 'n: 0.0'])).toBe(true);
    expect(onlyZeros(['started: 40, finished: 0'])).toBe(false);
    expect(onlyZeros(['n: 0', 'n: 12'])).toBe(false);
  });

  describe('Settings › Hub agent', () => {
    it('pieces 8-10: candidate cards on, 60/30/10, hypotheses counted; a split must add to 100', () => {
      const s = hubAgentSettings({});
      expect(s).toMatchObject({
        autoDraft: true,
        candidateCards: true,
        candidatesPerRun: 15,
        bucketLane: 60,
        bucketEmerging: 30,
        bucketWildcard: 10,
        laneHypotheses: true,
        sourceWeights: {},
        themeBuckets: {},
      });
      // A stored split that doesn't add up reads as the default.
      expect(
        hubAgentSettings({
          bucketLane: 90,
          bucketEmerging: 30,
          bucketWildcard: 10,
        }).bucketLane,
      ).toBe(60);
      expect(() => patchHubAgentSettings(s, { bucketLane: 70 })).toThrow(
        'must add up to 100',
      );
      const next = patchHubAgentSettings(s, {
        bucketLane: 70,
        bucketEmerging: 20,
        bucketWildcard: 10,
        candidateCards: false,
        sourceWeights: { notes: 1.5 },
        themeBuckets: { 'offline-mode': 'out' },
      });
      expect(next).toMatchObject({
        bucketLane: 70,
        candidateCards: false,
        sourceWeights: { notes: 1.5 },
        themeBuckets: { 'offline-mode': 'out' },
      });
      expect(
        patchHubAgentSettings(next, { themeBuckets: { 'offline-mode': null } })
          .themeBuckets,
      ).toEqual({});
      expect(() =>
        patchHubAgentSettings(s, { sourceWeights: { notes: 9 } }),
      ).toThrow('from 0 to 3');
      expect(() =>
        patchHubAgentSettings(s, { themeBuckets: { x: 'wildcard' } }),
      ).toThrow('lane, emerging or out');
    });

    it("reads {} as the owner's defaults: off, Monday 09:00 IST, N 5, $30, bar 2/1, 1 in 5, 7 days, every source on", () => {
      const s = hubAgentSettings({});
      expect(s).toEqual(HUB_AGENT_DEFAULTS);
      expect(s.enabled).toBe(false);
      expect(runCapUsd(s)).toBe(7.5);
    });

    it('reads a value out of bounds as its default, and a source switched off as off', () => {
      const s = hubAgentSettings({ maxDrafts: 99, sources: { web: false } });
      expect(s.maxDrafts).toBe(5);
      expect(s.sources.web).toBe(false);
      expect(s.sources.notes).toBe(true);
    });

    it('12-25: the least never passes the most, and raising the most a day lets as many wait', () => {
      // Saved before the daily maximum existed: 5 waiting would have stopped the day at 5.
      expect(hubAgentSettings({ queueMax: 5 }).queueMax).toBe(20);
      const s = hubAgentSettings({ maxPerDay: 6, minPerDay: 2, queueMax: 6 });
      expect(s.queueMax).toBe(6);
      expect(patchHubAgentSettings(s, { maxPerDay: 12 }).queueMax).toBe(12);
      expect(patchHubAgentSettings(s, { queueMax: 3 }).queueMax).toBe(3);
      expect(() => patchHubAgentSettings(s, { minPerDay: 7 })).toThrow(
        /a day: the least/,
      );
      expect(() =>
        patchHubAgentSettings(s, { questionsMin: 3, questionsMax: 2 }),
      ).toThrow(/Questions per opportunity: the least/);
    });

    it('12-25: a question past the most stays in the draft as an open one', () => {
      const q = (text: string, criterionKey?: string) => ({
        text,
        proposedAnswers: ['a', 'b'],
        recipients: [],
        ...(criterionKey ? { criterionKey } : {}),
      });
      const out = withinQuestions(
        {
          prd: { aim: 'Fewer drop out.' },
          questions: [q('First?'), q('Second?', 'aim')],
        } as any,
        1,
      );
      expect(out.questions.map((x) => x.text)).toEqual(['First?']);
      expect(out.prd.aim).toBe('Fewer drop out.\n\nStill open: Second?');
    });

    it('refuses unknown keys, unknown sources and out-of-bounds numbers with a plain reason', () => {
      const s = hubAgentSettings({});
      expect(() => patchHubAgentSettings(s, { foo: 1 })).toThrow(
        /no Hub agent setting/,
      );
      expect(() =>
        patchHubAgentSettings(s, { sources: { slack: true } }),
      ).toThrow(/no source/);
      expect(() => patchHubAgentSettings(s, { maxDrafts: 0 })).toThrow(
        /from 1 to 10/,
      );
      expect(() => patchHubAgentSettings(s, { evidenceMinSignals: 1 })).toThrow(
        /from 2/,
      );
      expect(() =>
        patchHubAgentSettings(s, {
          evidenceMinSignals: 2,
          evidenceMinPersonNotes: 3,
        }),
      ).toThrow(/can't be more/);
      expect(
        patchHubAgentSettings(s, { enabled: true, monthlyUsd: 12.345 }),
      ).toMatchObject({ enabled: true, monthlyUsd: 12.35 });
    });
  });

  describe('schedule and budget', () => {
    const s = { ...HUB_AGENT_DEFAULTS, enabled: true };

    it('is due on Monday from 09:00 IST, keyed by the IST date, and not before or on other days', () => {
      // 2026-12-21 is a Monday. 03:30 UTC = 09:00 IST.
      expect(scheduledRunDue(new Date('2026-12-21T03:29:00Z'), s)).toBeNull();
      expect(scheduledRunDue(new Date('2026-12-21T03:30:00Z'), s)).toBe(
        '2026-12-21',
      );
      expect(scheduledRunDue(new Date('2026-12-21T19:00:00Z'), s)).toBeNull(); // 00:30 Tue IST
      expect(scheduledRunDue(new Date('2026-12-22T05:00:00Z'), s)).toBeNull();
    });

    it('checks for new notes from the same hour on the other days, unless switched off', () => {
      expect(dailyNotesDue(new Date('2026-12-22T03:29:00Z'), s)).toBeNull();
      expect(dailyNotesDue(new Date('2026-12-22T03:30:00Z'), s)).toBe(
        '2026-12-22',
      );
      const monday = new Date('2026-12-21T05:00:00Z');
      expect(dailyNotesDue(monday, s)).toBeNull();
      const tuesday = new Date('2026-12-22T05:00:00Z');
      expect(dailyNotesDue(tuesday, { ...s, dailyNotes: false })).toBeNull();
      expect(
        dailyNotesDue(tuesday, {
          ...s,
          sources: { ...s.sources, notes: false },
        }),
      ).toBeNull();
      expect(dailyRunCapUsd(s)).toBe(1.5);
      // A plan, or one idea worked out: enough to end it, and never over a run's cap.
      expect(planRunCapUsd(s, 'plan')).toBe(7.5);
      expect(planRunCapUsd(s, 'session')).toBe(6);
      expect(planRunCapUsd({ ...s, monthlyUsd: 8 }, 'session')).toBe(2);
      expect(runBudget(s, 0, dailyRunCapUsd(s))).toEqual({ budgetUsd: 1.5 });
      expect(patchHubAgentSettings(s, { dailyNotes: false }).dailyNotes).toBe(
        false,
      );
      expect(s.useLessons).toBe(true);
      const off = patchHubAgentSettings(s, { useLessons: false });
      expect(hubAgentSettings(off).useLessons).toBe(false);
    });

    it('starts the month at IST midnight on the 1st', () => {
      expect(
        istMonthStart(new Date('2026-12-31T20:00:00Z')).toISOString(),
      ).toBe('2026-12-31T18:30:00.000Z');
    });

    it('a run gets the cap, or what is left this month; under 5 cents skips', () => {
      expect(runBudget(s, 0)).toEqual({ budgetUsd: 7.5 });
      expect(runBudget(s, 27)).toEqual({ budgetUsd: 3 });
      expect(runBudget(s, 29.97)).toEqual({ skip: 'budget_spent' });
    });
  });

  describe('the gate', () => {
    const personNote = randomUUID();
    const personNote2 = randomUUID();
    const pmNote = randomUUID();
    const decisionId = randomUUID();
    const settings: HubAgentSettings = { ...HUB_AGENT_DEFAULTS, enabled: true };
    const ctx = (over: Partial<GateContext> = {}): GateContext => ({
      runId: 'run',
      settings,
      maxDrafts: 5,
      notes: new Map([
        [personNote, { person: true, authorUserId: 7 }],
        [personNote2, { person: true, authorUserId: 8 }],
        [pmNote, { person: false, authorUserId: null }],
      ]),
      decisionIds: new Set([decisionId]),
      opportunityCodes: new Set(['OPP-0001']),
      people: new Set([3]),
      seenRefs: new Set(['bug_finding:b1', 'web:https://example.org/a']),
      open: [{ title: 'Offline voice notes for field workers' }],
      rejected: [
        {
          title: 'Weekly digest email for supervisors',
          sources: new Set(['notes']),
        },
      ],
      ...over,
    });
    const prd = {
      summary: 'S',
      problem: 'P',
      users: 'U',
      goal: 'G',
      scope: 'Sc',
      success: 'Su',
      evidence: 'E',
      openQuestions: 'Q',
    };
    const draft = (over: Record<string, unknown> = {}) => ({
      themeKey: 'onboarding-drop',
      title: 'Shorter first-run setup for new counsellors',
      summary: 'New counsellors stall on setup. Two notes and a bug say so.',
      prd,
      signals: [
        {
          ref: 's1',
          source: 'notes',
          sourceRef: `note:${personNote}`,
          noteId: personNote,
          seenAt: null,
          quote: 'setup took forever',
        },
        {
          ref: 's2',
          source: 'bug_hunter',
          sourceRef: 'bug_finding:b1',
          noteId: null,
          seenAt: null,
          quote: null,
        },
      ],
      claims: [
        {
          section: 'problem',
          text: 'Setup is slow.',
          signalRefs: ['s1', 's2'],
        },
      ],
      questions: [
        {
          text: 'Which step is slowest?',
          proposedAnswers: ['Profile', 'Voice check'],
          recipients: [{ userId: 7, why: 'author' }],
        },
      ],
      reviewer: {
        supported: true,
        notDuplicate: true,
        fitsStrategy: true,
        notes: '',
      },
      exploration: false,
      ...over,
    });

    it('lets a well-sourced draft through', () => {
      const out = gateDrafts([draft()], ctx());
      expect(out.dropped).toEqual([]);
      expect(out.accepted).toHaveLength(1);
    });

    it('12-28: one signal no person wrote is below the evidence bar', () => {
      const d = draft({
        signals: [draft().signals[1]],
        claims: [{ section: 'problem', text: 'x', signalRefs: ['s2'] }],
      });
      expect(gateDrafts([d], ctx()).dropped[0].reason).toMatch(/evidence bar/);
    });

    it('12-28: lets a draft through on one note or one saved plan', () => {
      const planNote = randomUUID();
      const one = (noteId: string) =>
        draft({
          signals: [
            { ...draft().signals[0], sourceRef: `note:${noteId}`, noteId },
          ],
          claims: [{ section: 'problem', text: 'x', signalRefs: ['s1'] }],
        });
      const withPlan = ctx();
      withPlan.notes.set(planNote, {
        person: true,
        authorUserId: 7,
        plan: true,
      });
      const out = gateDrafts([one(planNote)], withPlan);
      expect(out.dropped).toEqual([]);
      expect(out.accepted).toHaveLength(1);
      expect(gateDrafts([one(personNote)], withPlan).accepted).toHaveLength(1);
      // Every other check still applies to a plan's draft: here, the reviewer.
      const unsupported = {
        ...one(planNote),
        reviewer: { ...draft().reviewer, supported: false },
      };
      expect(gateDrafts([unsupported], withPlan).dropped[0].reason).toMatch(
        /could not support/,
      );
    });

    it('counts Analytics figures once, and never as the new source for a rejected theme', () => {
      const figure = (n: number) => ({
        ref: `a${n}`,
        source: 'analytics',
        sourceRef: `analytics:usage-${n}`,
      });
      const refs = ['analytics:usage-1', 'analytics:usage-2'];
      const claims = [{ section: 'problem', text: 'x', signalRefs: ['a1'] }];
      const seen = ctx({ seenRefs: new Set(refs) });
      const twoFigures = draft({ signals: [figure(1), figure(2)], claims });
      expect(gateDrafts([twoFigures], seen).dropped[0].reason).toMatch(
        /evidence bar/,
      );
      const withNote = {
        signals: [draft().signals[0], figure(1), figure(2)],
        claims,
      };
      expect(gateDrafts([draft(withNote)], seen).accepted).toHaveLength(1);
      expect(
        gateDrafts(
          [
            draft({
              ...withNote,
              title: 'Weekly digest email for supervisors',
            }),
          ],
          seen,
        ).dropped[0].reason,
      ).toMatch(/rejected/);
    });

    it('lets a draft cite the code and docs, and counts them for nothing', () => {
      const fact = (n: number) => ({
        ref: `codebase:change/${n}`,
        source: 'codebase',
        sourceRef: `codebase:change/${n}`,
      });
      const bug = draft().signals[1];
      const claims = [
        { section: 'problem', text: 'x', signalRefs: [fact(1).ref] },
      ];
      const seen = ctx({
        seenRefs: new Set([
          ...draft().signals.map((s) => s.sourceRef),
          fact(1).sourceRef,
          fact(2).sourceRef,
        ]),
      });
      // One bug finding and two facts is still one signal.
      expect(
        gateDrafts([draft({ signals: [bug, fact(1), fact(2)], claims })], seen)
          .dropped[0].reason,
      ).toMatch(/below the evidence bar \(1 signals/);
      const enough = [...draft().signals, fact(1)];
      expect(
        gateDrafts([draft({ signals: enough, claims })], seen).accepted,
      ).toHaveLength(1);
      // Only what a tool returned in this run may be cited.
      expect(
        gateDrafts([draft({ signals: enough, claims })], ctx()).dropped[0]
          .reason,
      ).toMatch(/no tool returned/);
    });

    it("needs a person's note when the owner keeps that bar: two non-person signals are not enough", () => {
      const d = draft({
        signals: [
          {
            ref: 's1',
            source: 'pm_agent',
            sourceRef: `note:${pmNote}`,
            noteId: pmNote,
          },
          {
            ref: 's2',
            source: 'bug_hunter',
            sourceRef: 'bug_finding:b1',
            noteId: null,
          },
        ],
      });
      expect(
        gateDrafts(
          [d],
          ctx({ settings: { ...settings, evidenceMinPersonNotes: 1 } }),
        ).dropped[0].reason,
      ).toMatch(/evidence bar/);
    });

    it("keeps the agent's own checklist results for the criteria sent, and none from an older ally-ai", () => {
      const kase = {
        criteriaSetId: randomUUID(),
        criteria: [
          { key: 'for_whom', required: true },
          { key: 'what_hurts', required: true },
        ],
      };
      const reviewer = {
        supported: true,
        notDuplicate: true,
        fitsStrategy: true,
        notes: '',
      };
      const run = (r: Record<string, unknown>) =>
        gateDrafts(
          [
            draft({
              prd: { for_whom: 'Field counsellors', what_hurts: 'Lost work' },
              reviewer: { ...reviewer, ...r },
            }),
          ],
          ctx({ case: kase }),
        ).accepted[0];
      const d = run({
        checklist: [
          { key: 'for_whom', met: true, why: 'ignored when met' },
          { key: 'what_hurts', met: 'yes', why: ' Says nothing of cost. ' },
          { key: 'for_whom', met: false, why: 'a repeat' },
          { key: 'made_up', met: false, why: 'x' },
        ],
      });
      // A failed check never drops the draft; only a real `true` counts as met.
      expect(d.reviewer.checklist).toEqual([
        { key: 'for_whom', met: true, why: '' },
        { key: 'what_hurts', met: false, why: 'Says nothing of cost.' },
      ]);
      expect(checksNotMet(d)).toEqual([
        { key: 'what_hurts', why: 'Says nothing of cost.' },
      ]);
      // A person's answer to a question on it settles it.
      expect(
        checksNotMet({
          reviewer: d.reviewer,
          questions: [{ criterionKey: 'what_hurts', status: 'answered' }],
        }),
      ).toEqual([]);
      expect(run({}).reviewer).not.toHaveProperty('checklist');
      expect(checksNotMet(run({}))).toEqual([]);
    });

    it('12-18 (piece 12): with the Opportunity case sent, a draft answers its criteria and keeps its type', () => {
      const kase = {
        criteriaSetId: randomUUID(),
        criteria: [
          { key: 'for_whom', required: true },
          { key: 'what_hurts', required: true },
          { key: 'nice_to_have', required: false },
        ],
      };
      const typeIds = new Map([['improvement', 'type-1']]);
      const c = ctx({ case: kase, typeIds });
      const answers = {
        for_whom: 'Field counsellors',
        what_hurts: 'Lost work',
      };
      const ok = gateDrafts(
        [
          draft({
            prd: answers,
            typeKey: 'improvement',
            questions: [
              {
                text: 'Who exactly?',
                proposedAnswers: ['A', 'B'],
                recipients: [{ userId: 3, why: 'expertise' }],
                criterionKey: 'for_whom',
              },
              {
                text: 'Which goal?',
                proposedAnswers: ['A', 'B'],
                recipients: [{ userId: 3, why: 'expertise' }],
                criterionKey: 'no_such_criterion',
              },
            ],
          }),
        ],
        c,
      );
      expect(ok.dropped).toEqual([]);
      const d = ok.accepted[0];
      expect(d.prd).toEqual(answers);
      expect(d.typeId).toBe('type-1');
      expect(d.caseCriteriaSetId).toBe(kase.criteriaSetId);
      expect(d.questions.map((q) => q.criterionKey)).toEqual([
        'for_whom',
        undefined,
      ]);
      // A required criterion left unanswered, or an old PRD section, drops the draft.
      const out = gateDrafts(
        [
          draft({ themeKey: 'a', prd: { for_whom: 'X' } }),
          draft({ themeKey: 'b', prd }),
        ],
        c,
      );
      expect(out.dropped.map((x) => x.reason)).toEqual([
        'the draft leaves criteria unanswered: what_hurts',
        expect.stringMatching(/unknown criterion/),
      ]);
      // An unknown type is kept as no type; without the case, the old sections still apply.
      expect(
        gateDrafts([draft({ prd: answers, typeKey: 'nope' })], c).accepted[0]
          .typeId,
      ).toBeNull();
      expect(
        gateDrafts([draft()], ctx()).accepted[0].caseCriteriaSetId,
      ).toBeNull();
    });

    it('12-18: a packed signal cited by its long ref (an answer to a draft question) passes the gate', () => {
      const sourceRef = `draft_answer:${randomUUID()}:${randomUUID()}`;
      const ref = `sig:${sourceRef}`;
      expect(ref.length).toBeGreaterThan(60);
      const c = ctx({
        settings: { ...settings, evidenceMinPersonNotes: 0 },
        packedRefs: new Set([sourceRef, 'judge:clarity:hi:2026-W51']),
      });
      const out = gateDrafts(
        [
          draft({
            signals: [
              {
                ref,
                source: 'draft_answers',
                sourceRef,
                noteId: null,
                seenAt: null,
                quote: 'q',
              },
              {
                ref: 'sig:judge:clarity:hi:2026-W51',
                source: 'quality_judges',
                sourceRef: 'judge:clarity:hi:2026-W51',
                noteId: null,
                seenAt: null,
                quote: 'q',
              },
            ],
            claims: Object.keys(prd).map((section) => ({
              section,
              text: 'c',
              signalRefs: [ref],
            })),
          }),
        ],
        c,
      );
      expect(out.dropped).toEqual([]);
      expect(out.accepted[0].signals[0].ref).toBe(ref);
    });

    it('12-18 (piece 7): with no note required, packed signals alone pass; a ref not packed is dropped', () => {
      const packed = (sourceRef: string, source: string, ref = 's1') => ({
        ref,
        source,
        sourceRef,
        noteId: null,
      });
      const ok = draft({
        signals: [
          packed('strategy_question:q1', 'strategy_questions'),
          packed('judge:language:hi:2026-W51', 'quality_judges', 's2'),
        ],
      });
      const c = ctx({
        packedRefs: new Set([
          'strategy_question:q1',
          'judge:language:hi:2026-W51',
        ]),
      });
      expect(settings.evidenceMinPersonNotes).toBe(0);
      expect(gateDrafts([ok], c).dropped).toEqual([]);
      const invented = draft({
        signals: [
          packed('strategy_question:q1', 'strategy_questions'),
          packed('strategy_question:q-not-packed', 'strategy_questions', 's2'),
        ],
      });
      expect(gateDrafts([invented], c).dropped[0].reason).toMatch(
        /no tool returned/,
      );
    });

    it('12-25: lets a question with nobody named through; it goes to whoever Settings lists', () => {
      const d = draft({
        questions: [
          { text: 'Q?', proposedAnswers: ['a', 'b'], recipients: [] },
        ],
      });
      const out = gateDrafts([d], ctx());
      expect(out.dropped).toEqual([]);
      expect(out.accepted[0].questions[0].recipients).toEqual([]);
    });

    it('12-25: the bar is skipped for what a person picked, never for what the agent picked', () => {
      const id = randomUUID();
      const d = draft({
        candidateDraftId: id,
        signals: [draft().signals[1]],
        claims: [{ section: 'problem', text: 'x', signalRefs: ['s2'] }],
      });
      const run = (byAgent: boolean) =>
        gateDrafts(
          [d],
          ctx({
            candidates: new Map([[id, { themeKey: d.themeKey, byAgent }]]),
          }),
        );
      expect(run(false).dropped).toEqual([]);
      expect(run(true).dropped[0].reason).toMatch(/evidence bar/);
    });

    it('12-25: knows a write-up nothing judged from one a check refused', () => {
      expect(neverJudged(NOT_WRITTEN)).toBe(true);
      expect(neverJudged('not reviewed (the run was stopped)')).toBe(true);
      expect(neverJudged('no claims')).toBe(false);
      expect(leftOutKind('already released as OPP-3 (Logo)')).toBe('shipped');
    });

    it('drops invented citations: a note, a sourceRef or a person not in the run', () => {
      const unknownNote = randomUUID();
      const cases = [
        draft({
          signals: [
            {
              ref: 's1',
              source: 'notes',
              sourceRef: `note:${unknownNote}`,
              noteId: unknownNote,
            },
            draft().signals[1],
          ],
        }),
        draft({
          signals: [
            draft().signals[0],
            {
              ref: 's2',
              source: 'bug_hunter',
              sourceRef: 'bug_finding:zzz',
              noteId: null,
            },
          ],
        }),
        draft({
          questions: [
            {
              text: 'Q?',
              proposedAnswers: ['a', 'b'],
              recipients: [{ userId: 999, why: 'expertise' }],
            },
          ],
        }),
      ];
      const out = gateDrafts(cases, ctx());
      expect(out.accepted).toEqual([]);
      expect(out.dropped.map((d) => d.reason)).toEqual([
        'a note that was not in the run',
        'a bug_hunter signal no tool returned in this run',
        'a question names someone who was not in the run',
      ]);
    });

    it('accepts feedback and Opportunity signals only when packed', () => {
      const ok = draft({
        signals: [
          ...draft().signals,
          {
            ref: 's3',
            source: 'feedback',
            sourceRef: `decision:${decisionId}`,
            noteId: null,
          },
          {
            ref: 's4',
            source: 'opportunity',
            sourceRef: 'opportunity:OPP-0001',
            noteId: null,
          },
        ],
      });
      expect(gateDrafts([ok], ctx()).accepted).toHaveLength(1);
      const bad = draft({
        signals: [
          ...draft().signals,
          {
            ref: 's3',
            source: 'feedback',
            sourceRef: `decision:${randomUUID()}`,
            noteId: null,
          },
        ],
      });
      expect(gateDrafts([bad], ctx()).dropped[0].reason).toMatch(/feedback/);
    });

    it('drops a signal from a source switched off', () => {
      const off = ctx({
        settings: {
          ...settings,
          sources: { ...settings.sources, bug_hunter: false },
        },
      });
      expect(gateDrafts([draft()], off).dropped[0].reason).toMatch(
        /switched off/,
      );
    });

    it('checks the schema: summary of two sentences at most, PRD sections, 2–4 answers, cited claims', () => {
      const cases = [
        draft({ summary: 'One. Two. Three.' }),
        draft({ prd: { ...prd, users: '' } }),
        draft({
          questions: [
            {
              text: 'Q?',
              proposedAnswers: ['only one'],
              recipients: [{ userId: 7, why: 'author' }],
            },
          ],
        }),
        draft({
          claims: [{ section: 'problem', text: 'x', signalRefs: ['nope'] }],
        }),
        draft({ claims: [{ section: 'problem', text: 'x', signalRefs: [] }] }),
      ];
      const reasons = gateDrafts(cases, ctx()).dropped.map((d) => d.reason);
      expect(reasons[0]).toMatch(/two sentences/);
      expect(reasons[1]).toMatch(/leaves out users/);
      expect(reasons[2]).toMatch(/2 to 4/);
      expect(reasons[3]).toMatch(/does not list/);
      expect(reasons[4]).toMatch(/cites no signal/);
      expect(sentenceCount('A b. C d?')).toBe(2);
    });

    it('drops what fails the reviewer, with its notes', () => {
      const out = gateDrafts(
        [
          draft({
            reviewer: {
              supported: false,
              notDuplicate: true,
              fitsStrategy: true,
              notes: 'claim 2 unsourced',
            },
          }),
        ],
        ctx(),
      );
      expect(out.dropped[0].reason).toMatch(
        /could not support: claim 2 unsourced/,
      );
      // No strategy goal: only an exploration draft may say so.
      expect(
        gateDrafts(
          [
            draft({
              reviewer: {
                supported: true,
                notDuplicate: true,
                fitsStrategy: false,
              },
            }),
          ],
          ctx(),
        ).dropped[0].reason,
      ).toMatch(/strategy/);
      expect(
        gateDrafts(
          [
            draft({
              exploration: true,
              reviewer: {
                supported: true,
                notDuplicate: true,
                fitsStrategy: false,
              },
            }),
          ],
          ctx(),
        ).accepted,
      ).toHaveLength(1);
    });

    it('never duplicates an open Opportunity; a rejected one only with evidence from a new source', () => {
      expect(
        gateDrafts(
          [draft({ title: 'Offline voice notes for field workers' })],
          ctx(),
        ).dropped[0].reason,
      ).toMatch(/open or accepted/);
      // Rejected used only notes; this one brings Bug Hunter: allowed.
      expect(
        gateDrafts(
          [draft({ title: 'Weekly digest email for supervisors' })],
          ctx(),
        ).accepted,
      ).toHaveLength(1);
      const onlyNotes = draft({
        title: 'Weekly digest email for supervisors',
        signals: [
          draft().signals[0],
          {
            ref: 's2',
            source: 'notes',
            sourceRef: `note:${personNote2}`,
            noteId: personNote2,
          },
        ],
        claims: [{ section: 'problem', text: 'x', signalRefs: ['s1', 's2'] }],
      });
      expect(gateDrafts([onlyNotes], ctx()).dropped[0].reason).toMatch(
        /rejected/,
      );
    });

    it('holds the cap of N, the exploration share and one draft per theme', () => {
      const titles = [
        'Faster roleplay scoring feedback',
        'Supervisor review queue clean-up',
        'Hindi voice quality in simulations',
      ];
      const many = titles.map((title, i) =>
        draft({ themeKey: `t${i}`, title }),
      );
      const out = gateDrafts(many, ctx({ maxDrafts: 2 }));
      expect(out.accepted).toHaveLength(2);
      expect(out.dropped[0].reason).toMatch(/limit of 2/);
      const explore = [0, 1].map((i) =>
        draft({
          themeKey: `e${i}`,
          exploration: true,
          title: ['Peer mentoring circles', 'Offline course downloads'][i],
        }),
      );
      expect(gateDrafts(explore, ctx()).dropped[0].reason).toMatch(
        /exploration/,
      );
      expect(
        gateDrafts(
          [draft(), draft({ title: 'Something else entirely here' })],
          ctx(),
        ).dropped[0].reason,
      ).toMatch(/same theme/);
    });
  });

  it("copies a PM Agent filing as the card's own words, no person or tenant", () => {
    const body = pmFilingNote({
      title: 'Cache the catalog',
      payload: {
        problem: 'Slow lists',
        whyHeadline: 'p95 4s',
        opportunity: { description: 'Cache it' },
      },
    });
    expect(body).toContain('PM Agent recommendation: Cache the catalog');
    expect(body).toContain('Problem: Slow lists');
  });
});

describe('fitWaitingCards (12-22: cards wait until answered, cap 15)', () => {
  const w = (id: string, themeKey: string, score: number) => ({
    id,
    themeKey,
    score,
  });
  const f = (themeKey: string, score: number) => ({ themeKey, score });

  it('keeps every waiting card while there is room', () => {
    const out = fitWaitingCards([w('a', 'x', 1)], [f('y', 2)], 15);
    expect(out.write.map((c) => c.themeKey)).toEqual(['y']);
    expect(out.retire).toEqual([]);
  });

  it('a new card on a waiting theme replaces it, even with a lower score', () => {
    const out = fitWaitingCards([w('a', 'x', 9)], [f('x', 1)], 15);
    expect(out.write.map((c) => c.themeKey)).toEqual(['x']);
    expect(out.retire.map((c) => c.id)).toEqual(['a']);
    expect(out.replaced.map((c) => c.id)).toEqual(['a']);
  });

  it('when full, a stronger new card pushes out the weakest waiting one; a weaker one is not written', () => {
    const waiting = [w('a', 'p', 5), w('b', 'q', 1)];
    const out = fitWaitingCards(waiting, [f('r', 3), f('s', 0.5)], 2);
    expect(out.write.map((c) => c.themeKey)).toEqual(['r']);
    expect(out.retire.map((c) => c.id)).toEqual(['b']);
  });

  it('on a tie the waiting card keeps its place', () => {
    const out = fitWaitingCards([w('a', 'p', 2)], [f('r', 2)], 1);
    expect(out.write).toEqual([]);
    expect(out.retire).toEqual([]);
  });
});

describe('12-28: old Roadmap ideas are read a batch at a time', () => {
  type Note = { id: string; waitsForTurn?: number; unread?: true };
  const old = (id: string, waitsForTurn: number): Note => ({
    id,
    waitsForTurn,
  });
  const fresh = (id: string): Note => ({ id, unread: true });
  const ids = (l: { id: string }[]) => l.map((n) => n.id).join(' ');

  it('adds only the next batch, after everything else', () => {
    const notes: Note[] = [
      old('c', 2),
      old('a', 1),
      fresh('new'),
      old('b', 1),
      { id: 'read' },
    ];
    expect(ids(withOldIdeasInTurn<Note>(notes, 15, true))).toBe('new read a b');
    // Batch 1 read: 2 is next.
    expect(
      ids(withOldIdeasInTurn<Note>([old('c', 2), { id: 'a' }], 15, true)),
    ).toBe('a c');
  });

  it('holds them on a day with many new notes, and in a run that only writes one idea up', () => {
    const many = Array.from({ length: 8 }, (_, i) => fresh(`n${i}`));
    expect(withOldIdeasInTurn([...many, old('a', 1)], 15, true)).toHaveLength(
      8,
    );
    expect(
      withOldIdeasInTurn([...many.slice(1), old('a', 1)], 15, true),
    ).toHaveLength(8);
    expect(
      withOldIdeasInTurn([fresh('n'), old('a', 1)], 15, false),
    ).toHaveLength(1);
  });
});
