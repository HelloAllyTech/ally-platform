import { ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { AgentGatewayCallContext } from 'src/agent-gateway/agent-gateway.types';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import type { GenerationRunRequest } from '../generator/generator-ai.client';
import {
  GENERATOR_TOOLS,
  GENERATOR_LIMITS,
  HUB_AGENT_DEFAULTS,
} from '../generator/generator.constants';
import { bounded, HubGeneratorService } from '../generator/generator.service';
import { HubModelsService } from '../hub-models';
import type {
  PackedSignal,
  SignalConnector,
} from '../generator/signal-connectors';
import type {
  DraftQuestion,
  GeneratedDraftRow,
  GenerationRunRow,
  GeneratorStorePort,
} from '../generator/generator.store';

/**
 * Chunk 13g: the weekly generator's ally-be side, on fakes: the toggle-off rule, starting a run
 * (queue, budget, the packed inputs, the token's tools), the read tools, submit_drafts through the
 * gate, questions held by Hub holders only, moving drafts to the owners, and the owner's decision.
 */

const OWNER = 1;
const EXPERT = 2; // no Hub
const AUTHOR = 3;

class FakeStore {
  raw: Record<string, unknown> = {};
  runs: GenerationRunRow[] = [];
  drafts: (GeneratedDraftRow & { signals?: unknown[] })[] = [];
  sentToOwners: string[] = [];
  open = 0;
  spent = 0;
  pmCopied: string[] = [];
  oppRows = [
    {
      id: randomUUID(),
      code: 'OPP-0001',
      title: 'Offline voice notes',
      problem: 'p',
      stage: 'active',
      leaderUserId: OWNER,
      workerUserIds: [OWNER],
      rejectedFeedback: null,
    },
  ];
  calls: string[] = [];

  settingsRaw = jest.fn(async () => this.raw);
  spentSince = jest.fn(async () => this.spent);
  openDraftCount = jest.fn(async () => this.open);
  runningRun = jest.fn(
    async () => this.runs.find((r) => r.status === 'running') ?? null,
  );
  insertRun = jest.fn(async (row: Record<string, any>) => {
    if (
      row.trigger === 'schedule' &&
      this.runs.some((r) => r.scheduledFor === row.scheduledFor)
    )
      return null;
    const run = {
      id: randomUUID(),
      seenRefs: [],
      toolSpendUsd: 0,
      spendUsd: null,
      report: null,
      startedAt: new Date(),
      finishedAt: null,
      requestedByName: null,
      stopReason: null,
      ...row,
    } as unknown as GenerationRunRow;
    this.runs.push(run);
    return run;
  });
  finishRun = jest.fn(async (id: string, patch: Record<string, any>) => {
    const r = this.runs.find((x) => x.id === id);
    if (!r || r.status !== 'running') return false;
    Object.assign(r, patch);
    return true;
  });
  run = jest.fn(
    async (id: string) => this.runs.find((r) => r.id === id) ?? null,
  );
  staleRuns = jest.fn(async () => []);
  addSeenRefs = jest.fn(async (id: string, refs: string[]) => {
    const r = this.runs.find((x) => x.id === id)!;
    r.seenRefs = [...new Set([...r.seenRefs, ...refs])];
  });
  addToolSpend = jest.fn(async () => undefined);
  transaction = jest.fn(async (fn: (m: unknown) => unknown) => fn({}));
  insertDrafts = jest.fn(
    async (
      _m: unknown,
      runId: string,
      drafts: { draft: any; questions: DraftQuestion[] }[],
      dropped: unknown[],
    ) => {
      const out = drafts.map(({ draft, questions }) => {
        const row = {
          id: randomUUID(),
          runId,
          ...draft,
          questions,
          state: 'asking',
          createdAt: new Date(),
        } as GeneratedDraftRow;
        this.drafts.push(row);
        return { themeKey: draft.themeKey, draftId: row.id };
      });
      this.calls.push(`dropped:${dropped.length}`);
      return out;
    },
  );
  draft = jest.fn(
    async (id: string) => this.drafts.find((d) => d.id === id) ?? null,
  );
  draftsOfRun = jest.fn(async () => []);
  signals = jest.fn(async () => []);
  askingDrafts = jest.fn(async () =>
    this.drafts.filter((d) => d.state === 'asking'),
  );
  withQuestions = jest.fn(
    async (id: string, fn: (d: GeneratedDraftRow) => Promise<any>) => {
      const d = this.drafts.find((x) => x.id === id);
      if (!d) return null;
      const { questions, out } = await fn(d);
      if (questions) d.questions = questions;
      return out;
    },
  );
  sendToOwners = jest.fn(async (id: string) => {
    const d = this.drafts.find((x) => x.id === id);
    if (!d || d.state !== 'asking') return false;
    d.state = 'with_owner';
    this.sentToOwners.push(id);
    return true;
  });
  people = jest.fn(async () => [
    { userId: EXPERT, name: 'Expert', expertise: ['Onboarding'] },
  ]);
  names = jest.fn(
    async (ids: number[]) => new Map(ids.map((i) => [i, `P${i}`])),
  );
  pmFilingsToCopy = jest.fn(async () => [
    { id: 'card-1', title: 'Cache it', payload: { problem: 'Slow' } },
  ]);
  insertPmNote = jest.fn(async (id: string) => {
    this.pmCopied.push(id);
    return true;
  });
  issueReports = jest.fn(async () => [
    {
      sourceRef: 'issue_report:OPP-0900',
      title: 'Login loops',
      text: 't',
      seenAt: null,
    },
  ]);
  pmFindings = jest.fn(async () => []);
  ideaRows: any[] = [];
  notStartedIdeas = jest.fn(async () => this.ideaRows);
  markDecided = jest.fn(async (_m: unknown, id: string, state: string) => {
    const d = this.drafts.find((x) => x.id === id);
    if (!d || d.state !== 'with_owner') return null;
    d.state = state as never;
    return d;
  });
  writeOpportunity = jest.fn(async () => ({
    opportunityId: 'opp-9',
    code: 'OPP-0099',
    ideaId: 'idea-9',
  }));
}

function world(
  opts: {
    on?: boolean;
    hub?: number[];
    editors?: number[];
    models?: HubModelsService;
    connectors?: SignalConnector[];
  } = {},
) {
  const store = new FakeStore();
  (store as any).opportunities = jest.fn(async () => store.oppRows);
  store.raw = opts.on === false ? {} : { enabled: true };
  const hub = new Set(opts.hub ?? [OWNER, AUTHOR]);
  const posted: GenerationRunRequest[] = [];
  const ai = {
    start: jest.fn(async (b: GenerationRunRequest) => void posted.push(b)),
  };
  const personNote = randomUUID();
  const pmNote = randomUUID();
  const notes = {
    batch: jest.fn(async () => ({
      notes: [
        {
          id: personNote,
          source: 'person',
          authorUserId: AUTHOR,
          authorName: 'Author',
          body: 'setup took forever',
          createdAt: new Date(),
        },
        {
          id: pmNote,
          source: 'pm_agent',
          authorUserId: null,
          authorName: null,
          body: 'PM Agent recommendation: x',
          createdAt: new Date(),
        },
      ],
      next: null,
    })),
  };
  const decisions = {
    ownerIds: jest.fn(async () => [OWNER]),
    rejectionFeedbackSince: jest.fn(async () => []),
    waiting: jest.fn(async () => []),
  };
  const tokens = {
    sign: jest.fn(
      (c: { tools: readonly string[] }) => `token:${c.tools.join(',')}`,
    ),
    gatewayUrl: () => 'http://be/api/v1/internal/agent-gateway',
  };
  const toggles = {
    hasToggle: jest.fn(async (id: number) => hub.has(id)),
    listEnabledHolderIds: jest.fn(async () => [...hub]),
  };
  const access = {
    canEdit: jest.fn(async (id: number) =>
      (opts.editors ?? [OWNER]).includes(id),
    ),
  };
  const strategy = {
    statements: jest.fn(async () => ({
      version: 1,
      statements: [
        {
          id: 'g1',
          statement: 'Grow India',
          section: 's',
          sectionKey: 'k',
          status: 'decided',
        },
      ],
    })),
  };
  const strategyTools = {
    call: jest.fn(async (name: string) =>
      name === 'known_bugs'
        ? {
            ok: true,
            summary: '',
            result: {
              findings: [
                {
                  id: 'b1',
                  title: 'Setup crash',
                  repo: 'ally-web',
                  status: 'open',
                },
              ],
            },
          }
        : { ok: true, summary: '', result: { findings: [], suggestions: [] } },
    ),
  };
  const web = {
    search: jest.fn(async () => ({
      ok: true as const,
      items: [
        {
          sourceRef: 'web:https://ex.org',
          title: 'Ex',
          text: 't',
          seenAt: null,
        },
      ],
      costUsd: 0.04,
    })),
  };
  const service = new HubGeneratorService(
    store as unknown as GeneratorStorePort,
    ai,
    decisions as never,
    notes as never,
    tokens as never,
    toggles as never,
    access as never,
    strategy as never,
    strategyTools as never,
    web,
    opts.models,
    opts.connectors,
  );
  const tool = (name: string) => service.tools().find((t) => t.name === name)!;
  const ctxOf = (runId: string, name: string): AgentGatewayCallContext => ({
    agent: 'product_hub_agent',
    runId,
    tool: name,
  });
  return {
    store,
    service,
    ai,
    posted,
    notes,
    toggles,
    web,
    personNote,
    pmNote,
    tool,
    ctxOf,
    strategyTools,
  };
}

const prd = Object.fromEntries(
  [
    'summary',
    'problem',
    'users',
    'goal',
    'scope',
    'success',
    'evidence',
    'openQuestions',
  ].map((k) => [k, `${k} text`]),
);

describe('Hub agent generator (chunk 13g)', () => {
  describe('toggle off: nothing changes', () => {
    it('with the Hub agent setting off, the tick reads its setting and stops', async () => {
      const w = world({ on: false });
      await w.service.tick(new Date('2026-12-21T04:00:00Z'));
      expect(w.store.settingsRaw).toHaveBeenCalled();
      for (const spy of [
        w.store.runningRun,
        w.store.insertRun,
        w.store.pmFilingsToCopy,
        w.store.askingDrafts,
        w.store.staleRuns,
      ])
        expect(spy).not.toHaveBeenCalled();
      expect(w.ai.start).not.toHaveBeenCalled();
    });

    it('with PRODUCT_HUB off for every product owner, the tick does nothing', async () => {
      const w = world({ hub: [] });
      await w.service.tick(new Date('2026-12-21T04:00:00Z'));
      expect(w.store.insertRun).not.toHaveBeenCalled();
      expect(w.store.pmFilingsToCopy).not.toHaveBeenCalled();
    });

    it('Run now refuses without the Hub, without Settings edit, and while the agent is off', async () => {
      await expect(
        world({ hub: [] }).service.runNow(OWNER),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        world({ editors: [] }).service.runNow(OWNER),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        world({ on: false }).service.runNow(OWNER),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("a running run's tools stop answering once the agent is switched off", async () => {
      const w = world();
      const run = await w.service.runNow(OWNER);
      expect(await w.service.isRunning(run!.id)).toBe(true);
      w.store.raw = {};
      expect(await w.service.isRunning(run!.id)).toBe(false);
    });

    it('the questions list is empty for someone without the Hub', async () => {
      const w = world({ hub: [OWNER] });
      expect(await w.service.questionsFor(EXPERT)).toEqual([]);
    });
  });

  describe('starting a run', () => {
    it('Run now reserves the cap, packs the inputs and signs read tools + submit_drafts only', async () => {
      const w = world();
      w.store.open = 1;
      const run = await w.service.runNow(OWNER);
      expect(run).toMatchObject({
        status: 'running',
        capUsd: 7.5,
        maxDrafts: 4,
      });
      expect(w.posted).toHaveLength(1);
      const body = w.posted[0];
      expect(body).toMatchObject({
        runId: run!.id,
        budgetUsd: 7.5,
        maxDrafts: 4,
        explorationShare: 0.2,
        evidenceBar: { minSignals: 2, minPersonNotes: 0 },
        sources: [
          'notes',
          'pm_agent',
          'bug_hunter',
          'ux_signals',
          'issue_reports',
          'web',
          'strategy_questions',
          'shipped',
          'draft_answers',
          'hub_questions',
          'quality_judges',
          'org_usage',
        ],
        strategy: { goals: [{ id: 'g1', statement: 'Grow India' }] },
        gatewayUrl: 'http://be/api/v1/internal/agent-gateway',
      });
      expect(body.notes.map((n) => n.source)).toEqual(['person', 'pm_agent']);
      expect(body.people.map((p) => p.userId).sort()).toEqual(
        [EXPERT, AUTHOR, OWNER].sort(),
      );
      expect(body.prdSections).toContain('problem');
      expect(body.runToken).toBe(
        `token:${[
          GENERATOR_TOOLS.PM_FINDINGS,
          GENERATOR_TOOLS.BUG_FINDINGS,
          GENERATOR_TOOLS.UX_SIGNALS,
          GENERATOR_TOOLS.ISSUE_REPORTS,
          GENERATOR_TOOLS.WEB_SEARCH,
          GENERATOR_TOOLS.RENEW_TOKEN,
          GENERATOR_TOOLS.SUBMIT,
        ].join(',')}`,
      );
      await expect(w.service.runNow(OWNER)).rejects.toThrow(/A run is going/);
    });

    it('a source switched off is neither packed nor in the token', async () => {
      const w = world();
      w.store.raw = { enabled: true, sources: { pm_agent: false, web: false } };
      await w.service.runNow(OWNER);
      expect(w.posted[0].notes.map((n) => n.source)).toEqual(['person']);
      expect(w.posted[0].runToken).not.toContain(GENERATOR_TOOLS.WEB_SEARCH);
      expect(w.posted[0].runToken).not.toContain(GENERATOR_TOOLS.PM_FINDINGS);
    });

    it("Roadmap ideas stay unread until switched on; then each is its owner's note, linked by idea:<id>", async () => {
      const w = world();
      const ideaId = randomUUID();
      w.store.ideaRows = [
        {
          id: ideaId,
          ownerUserId: AUTHOR,
          ownerName: 'Author',
          title: 'Faster setup',
          words: 'Setup should take one minute',
          createdAt: new Date('2026-12-08T00:00:00Z'),
        },
      ];
      await w.service.runNow(OWNER);
      expect(w.store.notStartedIdeas).not.toHaveBeenCalled();
      expect(w.posted[0].sources).not.toContain('roadmap_ideas');
      expect(w.posted[0].freshLook).toBe(true);
      // 12-16: the researcher's read tools travel in the start body (prod ran with none, so it
      // never researched). Every enabled tool source, never the submit or renew tools.
      const sent = (
        w.posted[0].tools as { name: string; description: string }[]
      ).map((t) => t.name);
      expect(sent).toEqual(
        expect.arrayContaining([
          'hub_gen_bug_findings',
          'hub_gen_ux_signals',
          'hub_gen_issue_reports',
          'hub_gen_pm_findings',
          'hub_gen_web_search',
        ]),
      );
      expect(sent).not.toContain('submit_drafts');
      expect(sent).not.toContain('hub_gen_renew_token');
      expect(
        (w.posted[0].tools as { description: string }[]).every(
          (t) => t.description,
        ),
      ).toBe(true);
      w.store.runs[0].status = 'finished';

      w.store.raw = { enabled: true, sources: { roadmap_ideas: true } };
      const run = (await w.service.runNow(OWNER))!;
      const body = w.posted[1];
      expect(body.sources).toContain('roadmap_ideas');
      expect(body.notes.find((n) => n.id === ideaId)).toMatchObject({
        source: 'roadmap_ideas',
        authorUserId: AUTHOR,
        body: 'Faster setup\nSetup should take one minute',
      });
      expect(run.inputCounts).toMatchObject({ roadmapIdeas: 1 });
      expect(w.store.runs[1].inputRefs.notes).toContainEqual({
        id: ideaId,
        person: true,
        authorUserId: AUTHOR,
        idea: true,
      });

      const draft = {
        themeKey: 'setup',
        title: 'Shorter first-run setup',
        summary: 'Setup is slow.',
        prd,
        signals: [
          {
            ref: 's1',
            source: 'roadmap_ideas',
            sourceRef: `idea:${ideaId}`,
            noteId: ideaId,
            quote: 'Setup should take one minute',
          },
          {
            ref: 's2',
            source: 'notes',
            sourceRef: `note:${w.personNote}`,
            noteId: w.personNote,
          },
        ],
        claims: [
          { section: 'problem', text: 'Slow', signalRefs: ['s1', 's2'] },
        ],
        questions: [],
        reviewer: {
          supported: true,
          notDuplicate: true,
          fitsStrategy: true,
          notes: '',
        },
        exploration: false,
      };
      const wrongRef = {
        ...draft,
        themeKey: 'wrong',
        title: 'Something else entirely here',
        signals: [
          { ...draft.signals[0], sourceRef: `note:${ideaId}` },
          draft.signals[1],
        ],
      };
      const out = await w
        .tool(GENERATOR_TOOLS.SUBMIT)
        .run(
          { runId: run.id, spendUsd: 0.1, drafts: [draft, wrongRef] },
          w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
        );
      expect(out).toMatchObject({
        accepted: [{ themeKey: 'setup' }],
        dropped: [{ themeKey: 'wrong' }],
      });
    });

    it('a full queue or a spent budget skips the run without calling ally-ai', async () => {
      const w = world();
      w.store.open = 5;
      expect(await w.service.runNow(OWNER)).toMatchObject({
        status: 'skipped',
        stopReason: 'queue_full',
      });
      w.store.open = 0;
      w.store.spent = 29.99;
      expect(await w.service.runNow(OWNER)).toMatchObject({
        status: 'skipped',
        stopReason: 'budget_spent',
      });
      expect(w.ai.start).not.toHaveBeenCalled();
    });

    it('ally-ai refusing the start fails the run with the reason', async () => {
      const w = world();
      w.ai.start.mockRejectedValueOnce(
        new Error('ally-ai did not start the Hub agent run (503)'),
      );
      expect(await w.service.runNow(OWNER)).toMatchObject({
        status: 'failed',
        stopReason: 'start_failed',
      });
    });

    it('the schedule starts once on Monday from 09:00 IST, and copies PM Agent filings as notes', async () => {
      const w = world();
      await w.service.tick(new Date('2026-12-21T03:00:00Z')); // 08:30 IST
      expect(w.ai.start).not.toHaveBeenCalled();
      expect(w.store.pmCopied).toEqual(['card-1']);
      const out = await w.service.tick(new Date('2026-12-21T04:00:00Z'));
      expect(out.started).toBeTruthy();
      w.store.runs[0].status = 'finished';
      expect(
        (await w.service.tick(new Date('2026-12-21T05:00:00Z'))).started,
      ).toBeNull();
      expect(w.ai.start).toHaveBeenCalledTimes(1);
    });
  });

  describe('12-18 (piece 12): drafts answer the Opportunity case', () => {
    it('with its switch on, sends the case criteria and the types, and keeps them for the gate', async () => {
      const w = world();
      w.service.caseDrafts = true;
      const setId = randomUUID();
      (w.store as any).caseShape = jest.fn(async () => ({
        pieceId: randomUUID(),
        criteriaSetId: setId,
        criteria: [
          { key: 'for_whom', label: 'L1', check: 'C1', required: true },
          { key: 'aim', label: 'L2', check: 'C2', required: false },
        ],
      }));
      (w.store as any).ideaTypes = jest.fn(async () => [
        { id: 'type-1', key: 'improvement', name: 'Improvement' },
      ]);
      const run = await w.service.runNow(OWNER);
      const body = w.posted[0];
      expect(body.caseCriteria).toEqual([
        { key: 'for_whom', label: 'L1', check: 'C1', required: true },
        { key: 'aim', label: 'L2', check: 'C2', required: false },
      ]);
      expect(body.types).toEqual([{ key: 'improvement', name: 'Improvement' }]);
      const row = w.store.runs.find((r) => r.id === run!.id)!;
      expect(row.inputRefs.case).toEqual({
        criteriaSetId: setId,
        criteria: [
          { key: 'for_whom', required: true },
          { key: 'aim', required: false },
        ],
      });
      expect(row.inputRefs.typeIds).toEqual({ improvement: 'type-1' });
    });

    it('switched off, or with no case piece in Settings, the run sends PRD sections as before', async () => {
      const off = world();
      off.service.caseDrafts = false;
      (off.store as any).caseShape = jest.fn();
      await off.service.runNow(OWNER);
      expect((off.store as any).caseShape).not.toHaveBeenCalled();
      expect(off.posted[0].caseCriteria).toBeUndefined();
      const w = world();
      w.service.caseDrafts = true;
      await w.service.runNow(OWNER);
      expect(w.posted[0].caseCriteria).toBeUndefined();
      expect(w.posted[0].prdSections.length).toBeGreaterThan(0);
    });
  });

  describe('12-18 (piece 7): signals from every source', () => {
    const signal = (over: Partial<PackedSignal> = {}): PackedSignal => ({
      source: 'strategy_questions',
      sourceRef: 'strategy_question:q1',
      observed: 'Open Strategy question: do Hindi learners stay?',
      seenAt: '2026-12-10T00:00:00Z',
      ...over,
    });
    const connector = (
      source: SignalConnector['source'],
      read: SignalConnector['read'],
    ): SignalConnector => ({ source, read });

    it('packs each switched-on source in one shape, checked and capped, and the gate takes only those refs', async () => {
      const w = world({
        connectors: [
          connector('strategy_questions', async () => [
            signal(),
            signal(), // the same ref twice: sent once
            signal({ sourceRef: 'bug_finding:x' }), // another source's prefix
            signal({ sourceRef: 'strategy_question:q2', observed: '  ' }),
            signal({
              sourceRef: 'strategy_question:q3',
              observed: 'x'.repeat(5000),
              authorUserId: 41,
            }),
          ]),
          connector('quality_judges', async () => {
            throw new Error('judge tables are down');
          }),
        ],
      });
      const run = await w.service.runNow(OWNER);
      const body = w.posted[0];
      expect(body.signals!.map((x) => x.sourceRef)).toEqual([
        'strategy_question:q1',
        'strategy_question:q3',
      ]);
      expect(body.signals![1].observed.length).toBe(
        GENERATOR_LIMITS.SIGNAL_OBSERVED_MAX,
      );
      // A staff member who wrote a signal may be asked the draft's questions.
      expect(body.people.map((p) => p.userId)).toContain(41);
      // A failing source is left out; the run still starts.
      expect(run).toMatchObject({ status: 'running' });
      const row = w.store.runs.find((r) => r.id === run!.id)!;
      expect(row.inputCounts).toMatchObject({
        signals: 2,
        signals_strategy_questions: 2,
      });
      expect(row.inputRefs.signals).toEqual([
        'strategy_question:q1',
        'strategy_question:q3',
      ]);
    });

    it('a source switched off is never read', async () => {
      const read = jest.fn(async () => [signal()]);
      const w = world({
        connectors: [connector('strategy_questions', read)],
      });
      w.store.raw = {
        ...w.store.raw,
        sources: { strategy_questions: false },
      };
      await w.service.runNow(OWNER);
      expect(read).not.toHaveBeenCalled();
      expect(w.posted[0].signals).toEqual([]);
    });
  });

  describe('12-17: Settings › Models', () => {
    const modelsService = (stored: Record<string, string>) =>
      new HubModelsService(
        {
          getRepository: () => ({
            findOne: async () => ({ models: stored }),
          }),
        } as never,
        {
          resolve: async (o: { fallbackModel: string }) => ({
            model: o.fallbackModel,
          }),
        } as never,
        { getModels: async () => [] } as never,
      );

    it('sends each generator role the Hub drafter, its backup and their prices', async () => {
      const w = world({ models: modelsService({ drafter: 'gpt-4.1-mini' }) });
      await w.service.runNow(OWNER);
      const body = w.posted[0];
      expect(Object.keys(body.roles!)).toEqual([
        'agent',
        'namer',
        'researcher',
        'drafter',
        'reviewer',
      ]);
      expect(body.roles!.drafter).toEqual({
        model: 'gpt-4.1-mini',
        backupModel: 'gemini-2.5-flash',
      });
      expect(body.prices!['gpt-4.1-mini']).toBeDefined();
      expect(body.prices!['gemini-2.5-flash']).toBeDefined();
    });

    it("an empty setting sends today's models", async () => {
      const w = world({ models: modelsService({}) });
      await w.service.runNow(OWNER);
      expect(w.posted[0].roles!.agent).toEqual({
        model: 'gemini-3-flash-preview',
        backupModel: 'gemini-2.5-flash',
      });
    });

    it('without the service the body carries no roles (ally-ai keeps its defaults)', async () => {
      const w = world();
      await w.service.runNow(OWNER);
      expect(w.posted[0].roles).toBeUndefined();
    });
  });

  describe('read tools and submit_drafts', () => {
    async function started() {
      const w = world();
      const run = (await w.service.runNow(OWNER))!;
      return { ...w, runId: run.id };
    }

    it('a read tool returns items and remembers their sourceRefs on the run', async () => {
      const w = await started();
      const out = await w
        .tool(GENERATOR_TOOLS.BUG_FINDINGS)
        .run({}, w.ctxOf(w.runId, 'x'));
      expect(out).toMatchObject({
        ok: true,
        source: 'bug_hunter',
        items: [{ sourceRef: 'bug_finding:b1' }],
      });
      expect(w.store.runs[0].seenRefs).toContain('bug_finding:b1');
      await w
        .tool(GENERATOR_TOOLS.WEB_SEARCH)
        .run({ query: 'counsellor onboarding' }, w.ctxOf(w.runId, 'x'));
      expect(w.store.addToolSpend).toHaveBeenCalledWith(w.runId, 0.04);
    });

    it('a read tool refuses a source switched off in the run', async () => {
      const w = await started();
      (w.store.runs[0].settings as any).sources = {
        ...HUB_AGENT_DEFAULTS.sources,
        issue_reports: false,
      };
      await expect(
        w.tool(GENERATOR_TOOLS.ISSUE_REPORTS).run({}, w.ctxOf(w.runId, 'x')),
      ).rejects.toBeInstanceOf(AgentGatewayRefusal);
    });

    it('writes the drafts that pass, drops the rest with the reason, and finishes the run', async () => {
      const w = await started();
      await w.tool(GENERATOR_TOOLS.BUG_FINDINGS).run({}, w.ctxOf(w.runId, 'x'));
      const good = {
        themeKey: 'setup',
        title: 'Shorter first-run setup',
        summary: 'Setup is slow. People and a bug say so.',
        prd,
        signals: [
          {
            ref: 's1',
            source: 'notes',
            sourceRef: `note:${w.personNote}`,
            noteId: w.personNote,
            quote: 'setup took forever',
          },
          { ref: 's2', source: 'bug_hunter', sourceRef: 'bug_finding:b1' },
        ],
        claims: [
          {
            section: 'problem',
            text: 'Setup is slow',
            signalRefs: ['s1', 's2'],
          },
        ],
        questions: [
          {
            text: 'Which step?',
            proposedAnswers: ['Profile', 'Voice'],
            recipients: [
              { userId: AUTHOR, why: 'author' },
              { userId: EXPERT, why: 'expertise' },
            ],
          },
          {
            text: 'How many drop?',
            proposedAnswers: ['Few', 'Many'],
            recipients: [{ userId: EXPERT, why: 'expertise' }],
          },
        ],
        reviewer: {
          supported: true,
          notDuplicate: true,
          fitsStrategy: true,
          notes: '',
        },
        exploration: false,
      };
      const single = {
        ...good,
        themeKey: 'one-note',
        title: 'A thing from one note only',
        signals: [good.signals[0]],
        claims: [{ section: 'problem', text: 'x', signalRefs: ['s1'] }],
      };
      const out = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: w.runId,
          spendUsd: 1.23,
          drafts: [good, single],
          watching: [
            { themeKey: 'quiet', summary: 's', missing: 'a second signal' },
          ],
          report: {
            inputs: {},
            themes: [],
            belowBar: [],
            dropped: [{ themeKey: 'x', reason: 'reviewer' }],
          },
        },
        w.ctxOf(w.runId, GENERATOR_TOOLS.SUBMIT),
      );
      expect(out).toMatchObject({
        ok: true,
        accepted: [{ themeKey: 'setup' }],
        dropped: [{ themeKey: 'one-note' }],
      });
      const run = w.store.runs[0];
      expect(run).toMatchObject({
        status: 'finished',
        stopReason: 'drafts_written',
        spendUsd: 1.23,
      });
      expect((run.report as any).dropped.map((d: any) => d.by)).toEqual([
        'agent',
        'gate',
      ]);
      const draft = w.store.drafts[0];
      // The expert has no Hub: their question goes to the author who has it, or to the owners.
      expect(draft.questions.map((q) => q.holders)).toEqual([
        [AUTHOR],
        [OWNER],
      ]);
      // A second submit is refused: the run is finished.
      await expect(
        w
          .tool(GENERATOR_TOOLS.SUBMIT)
          .run({ drafts: [] }, w.ctxOf(w.runId, 'x')),
      ).rejects.toBeInstanceOf(AgentGatewayRefusal);

      // Questions in Decisions, answered → the draft goes to the product owners.
      const mine = await w.service.questionsFor(AUTHOR);
      expect(mine).toHaveLength(1);
      await expect(
        w.service.answer(EXPERT, draft.id, mine[0].questionId, { chosen: 0 }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(
        await w.service.answer(AUTHOR, draft.id, mine[0].questionId, {
          chosen: 1,
          text: 'mostly',
        }),
      ).toEqual({
        status: 'answered',
        sentToOwners: false,
      });
      expect(draft.questions[0].answer).toMatchObject({
        text: 'Voice. mostly',
        userId: AUTHOR,
      });
      const owners = await w.service.questionsFor(OWNER);
      await w.service.pass(OWNER, draft.id, owners[0].questionId, {
        toUserId: AUTHOR,
      });
      expect(await w.service.questionsFor(OWNER)).toEqual([]);
      const passed = await w.service.questionsFor(AUTHOR);
      expect(
        (
          await w.service.answer(AUTHOR, draft.id, passed[0].questionId, {
            text: 'About a third',
          })
        ).sentToOwners,
      ).toBe(true);
      expect(w.store.sentToOwners).toEqual([draft.id]);

      // The product owner accepts: the Opportunity is written and the draft marked accepted.
      expect(
        await w.service.accept({} as never, {
          decisionId: 'd',
          generatedDraftId: draft.id,
          decidedBy: OWNER,
          leaderUserId: AUTHOR,
        }),
      ).toEqual({
        opportunityId: 'opp-9',
        code: 'OPP-0099',
        ideaId: 'idea-9',
        pinned: false,
        title: 'Shorter first-run setup',
      });
      expect(draft.state).toBe('accepted');
      await expect(
        w.service.reject({} as never, {
          decisionId: 'd',
          generatedDraftId: draft.id,
          decidedBy: OWNER,
          feedback: 'no',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('unanswered questions expire after Settings days and the draft goes to the owners', async () => {
      const w = await started();
      w.store.drafts.push({
        id: 'd1',
        state: 'asking',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        questions: [
          {
            id: 'q',
            status: 'asked',
            holders: [OWNER],
            recipients: [],
            passes: [],
            answer: null,
          } as never,
        ],
      } as never);
      expect(
        await w.service.advanceDrafts(new Date('2026-12-05T00:00:00Z')),
      ).toBe(0);
      expect(
        await w.service.advanceDrafts(new Date('2026-12-09T00:00:00Z')),
      ).toBe(1);
      expect(
        w.store.drafts.find((d) => d.id === 'd1')!.questions[0].status,
      ).toBe('expired');
    });

    it('rejects: the draft is closed for good', async () => {
      const w = world();
      w.store.drafts.push({
        id: 'd2',
        state: 'with_owner',
        questions: [],
      } as never);
      await w.service.reject({} as never, {
        decisionId: 'x',
        generatedDraftId: 'd2',
        decidedBy: OWNER,
        feedback: 'not now',
      });
      expect(w.store.drafts[0].state).toBe('rejected');
    });
  });
});

describe('Hub agent run report size (12-17)', () => {
  it('keeps the leading items of a list over its cap, not a bare marker', () => {
    const themes = Array.from({ length: 300 }, (_, i) => ({
      themeKey: `theme-${i}`,
      title: 'x'.repeat(80),
    }));
    const kept = bounded(themes, 2000) as typeof themes;
    expect(Array.isArray(kept)).toBe(true);
    expect(kept.length).toBeGreaterThan(5);
    expect(kept[0].themeKey).toBe('theme-0');
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(2000);
  });

  it('passes small values through and marks a big non-list', () => {
    expect(bounded([{ a: 1 }], 100)).toEqual([{ a: 1 }]);
    expect(bounded({ big: 'y'.repeat(500) }, 100)).toEqual({ truncated: true });
  });
});
