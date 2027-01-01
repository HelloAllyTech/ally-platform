import type { HubMetric } from '../shelf/metrics.rules';
import { MANAGE_ROOM } from '../generator/manage.rules';
import { ONE_PAGE_LIMITS } from '../shelf/one-page.rules';
import { directPage, METRIC, rawPage } from './shelf.fixtures';
import { testJobs } from './piece-world';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { AgentGatewayCallContext } from 'src/agent-gateway/agent-gateway.types';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import type { GenerationRunRequest } from '../generator/generator-ai.client';
import {
  GENERATOR_TOOLS,
  GENERATOR_LIMITS,
  GENERATOR_DESK_MODEL,
  GENERATOR_WRITER_MODEL,
  HUB_AGENT_DEFAULTS,
} from '../generator/generator.constants';
import { bounded, HubGeneratorService } from '../generator/generator.service';
import { HubModelsService } from '../hub-models';
import type {
  PackedSignal,
  SignalConnector,
} from '../generator/signal-connectors';
import { SHELF } from '../shelf/shelf.constants';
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

const ANALYTICS_REF =
  'analytics:usage /analytics?tab=highlights&sub=platform&range=90d 2026-09-23..2026-12-22';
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
  sent = 0;
  sentSince = jest.fn(async () => this.sent);
  runningRun = jest.fn(
    async () => this.runs.find((r) => r.status === 'running') ?? null,
  );
  running = jest.fn(async () =>
    this.runs.filter((r) => r.status === 'running'),
  );
  insertRun = jest.fn(async (row: Record<string, any>) => {
    if (
      ['schedule', 'new_notes', 'daily_min'].includes(row.trigger) &&
      this.runs.some(
        (r) => r.trigger === row.trigger && r.scheduledFor === row.scheduledFor,
      )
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
  newNotes = false;
  hasNewNotes = jest.fn(async () => this.newNotes);
  scheduledRunTaken = jest.fn(async (trigger: string, date: string) =>
    this.runs.some((r) => r.trigger === trigger && r.scheduledFor === date),
  );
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
  insertNoteTopics = jest.fn(async () => undefined);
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
  signals = jest.fn(async (id: string) => this.sigs.get(id) ?? []);
  askingDrafts = jest.fn(async () =>
    this.drafts.filter((d) => d.state === 'asking'),
  );
  draftsWithOpenQuestions = jest.fn(async () =>
    this.drafts.filter(
      (d) =>
        ['asking', 'with_owner', 'waiting'].includes(d.state) &&
        d.questions.some((q) => q.status === 'asked'),
    ),
  );
  withQuestions = jest.fn(
    async (id: string, fn: (d: GeneratedDraftRow) => Promise<any>) => {
      const d = this.drafts.find((x) => x.id === id);
      if (!d) return null;
      const { questions, move, out } = await fn(d);
      if (questions) d.questions = questions;
      if (move) Object.assign(d, { state: move, draftRunId: null });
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
  roles = testJobs();
  jobs = jest.fn(async () => this.roles);
  reminderWorkingDays = jest.fn(async () => 2);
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
  // Pieces 8-9: candidates.
  sigs = new Map<string, any[]>();
  declinedSince = jest.fn(async () =>
    this.drafts
      .filter((d) => d.state === 'declined')
      .map((d) => ({
        id: d.id,
        title: d.title,
        reason: d.reactionReason ?? null,
        note: d.reactionNote ?? null,
        reactedAt: new Date(),
      })),
  );
  insertCandidates = jest.fn(
    async (_m: unknown, runId: string, cands: any[], authors: Map<any, any>) =>
      cands.map((c) => {
        const row = {
          id: randomUUID(),
          runId,
          themeKey: c.themeKey,
          title: c.title,
          summary: c.problem,
          state: 'candidate',
          bucket: c.bucket,
          laneId: c.laneId,
          card: {
            problem: c.problem,
            why: c.why,
            size: c.size,
            evidence: c.evidence,
            labels: c.labels,
            score: c.score,
          },
          reaction: null,
          draftRunId: null,
          questions: [],
          createdAt: new Date(),
        } as unknown as GeneratedDraftRow;
        this.drafts.push(row);
        this.sigs.set(
          row.id,
          c.signals.map((x: any) => ({
            ...x,
            authorUserId: x.noteId ? (authors.get(x.noteId) ?? null) : null,
          })),
        );
        return { themeKey: c.themeKey, draftId: row.id };
      }),
  );
  keepNotes = jest.fn(async () => undefined);
  lapseCandidates = jest.fn(async (_m: unknown, ids: string[]) => {
    let n = 0;
    for (const d of this.drafts)
      if (ids.includes(d.id) && d.state === 'candidate' && !d.reaction) {
        d.state = 'lapsed';
        n += 1;
      }
    return n;
  });
  openCandidates = jest.fn(async () =>
    this.drafts.filter((d) => d.state === 'candidate' && !d.reaction),
  );
  react = jest.fn(async (id: string, r: any) => {
    const d = this.drafts.find((x) => x.id === id);
    if (!d || d.state !== 'candidate' || d.reaction) return null;
    d.reaction = r.reaction;
    d.reactionReason = r.reason;
    d.reactionNote = r.note;
    d.reactedBy = r.userId;
    d.state =
      r.reaction === 'down'
        ? 'declined'
        : r.reaction === 'later'
          ? 'later'
          : 'candidate';
    return d;
  });
  likedToDraft = jest.fn(async (n: number) =>
    this.drafts
      .filter(
        (d) => d.state === 'candidate' && d.reaction === 'up' && !d.draftRunId,
      )
      .slice(0, n),
  );
  pickStrongest = jest.fn(async (n: number) => {
    const best = this.drafts
      .filter((d) => d.state === 'candidate' && !d.reaction)
      .sort(
        (a, b) => ((b.card as any)?.score ?? 0) - ((a.card as any)?.score ?? 0),
      )
      .slice(0, n);
    for (const d of best) Object.assign(d, { reaction: 'up', reactedBy: null });
    return best.length;
  });
  takeForRun = jest.fn(async (ids: string[], runId: string) =>
    this.drafts
      .filter((d) => ids.includes(d.id) && !d.draftRunId)
      .map((d) => {
        d.draftRunId = runId;
        return d.id;
      }),
  );
  releaseRun = jest.fn(async (runId: string) => {
    for (const d of this.drafts)
      if (d.draftRunId === runId) d.draftRunId = null;
  });
  putBackStranded = jest.fn(async () => 0);
  writeCandidateDraft = jest.fn(
    async (_m: unknown, id: string, draft: any, questions: DraftQuestion[]) => {
      const d = this.drafts.find((x) => x.id === id);
      if (!d || d.state !== 'candidate') return false;
      Object.assign(d, {
        title: draft.title,
        summary: draft.summary,
        prd: draft.prd,
        questions,
        state: 'asking',
      });
      return true;
    },
  );
  // 12-25: asking before dropping.
  holdCandidate = jest.fn(async (_m: unknown, h: any, questions: any[]) => {
    const d = this.drafts.find((x) => x.id === h.draftId)!;
    Object.assign(d, {
      state: 'waiting',
      waiting: { ...h.waiting, since: new Date().toISOString() },
      summary: h.summary || d.summary,
      prd: h.prd,
      claims: h.claims,
      questions,
      draftRunId: null,
    });
    return true;
  });
  stopCandidate = jest.fn(async (_m: unknown, id: string, reason: string) => {
    const d = this.drafts.find((x) => x.id === id)!;
    Object.assign(d, { state: 'lapsed', dropReason: reason });
  });
  putBack = jest.fn(async (_m: unknown, id: string) => {
    this.drafts.find((x) => x.id === id)!.draftRunId = null;
  });
  given = new Map<number, number>();
  givenSince = jest.fn(async () => new Map(this.given));
  earlier: DraftQuestion[] = [];
  earlierQuestions = jest.fn(async () => this.earlier);
  tests = new Set<string>();
  testFeedback = jest.fn(async () => this.tests);
  accepted: any[] = [];
  acceptedExamples = jest.fn(async () => this.accepted);
  failCandidateDraft = jest.fn(
    async (_m: unknown, id: string, reason: string) => {
      const d = this.drafts.find((x) => x.id === id)!;
      d.state = 'dropped';
      d.dropReason = reason;
    },
  );
  writeOpportunity = jest.fn(async () => ({
    opportunityId: 'opp-9',
    code: 'OPP-0099',
    ideaId: 'idea-9',
  }));
}

const shelfFake = () => ({
  peopleWaiting: jest.fn(async () => 0),
  backlog: jest.fn(async () => 20),
  writesSince: jest.fn(async () => 0),
  places: jest.fn(async () => 10),
  recheckOld: jest.fn(async () => 0),
  sendBack: jest.fn(async () => true),
  saveParts: jest.fn(async () => undefined),
});

function world(
  opts: {
    on?: boolean;
    hub?: number[];
    editors?: number[];
    models?: HubModelsService;
    connectors?: SignalConnector[];
    candidates?: boolean;
    /** 12-23: the saved-plans import (absent: none, as before). */
    plans?: { importNew: jest.Mock };
    /** 12-25: "Looks like a bug" (absent: nobody is asked, as before). */
    bugQuestions?: Record<string, jest.Mock>;
    autoDraft?: boolean;
    lessons?: Record<string, jest.Mock>;
    /** 12-29: the shelf, with these metrics (absent: drafts as before). */
    metrics?: HubMetric[];
    shelf?: Record<string, jest.Mock>;
  } = {},
) {
  const store = new FakeStore();
  (store as any).opportunities = jest.fn(async () => store.oppRows);
  // The tests before pieces 8-9 run the old way (drafts straight away); candidates have their own.
  store.raw =
    opts.on === false
      ? {}
      : {
          enabled: true,
          autoDraft: opts.autoDraft === true,
          candidateCards: opts.candidates === true,
        };
  const hub = new Set(opts.hub ?? [OWNER, AUTHOR]);
  const posted: GenerationRunRequest[] = [];
  const ai = {
    start: jest.fn(async (b: GenerationRunRequest) => void posted.push(b)),
  };
  const personNote = randomUUID();
  const pmNote = randomUUID();
  const notes = {
    markReadByAgent: jest.fn(async () => undefined),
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
    looksAfterSettings: jest.fn(async (id: number) =>
      (opts.editors ?? [OWNER]).includes(id),
    ),
    isEligiblePerson: jest.fn(async () => true),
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
  const research = {
    run: jest.fn(
      async (): Promise<Record<string, unknown>> => ({
        ok: true,
        items: [
          {
            title: 'Analytics: Hindi roleplays, last 90 days',
            text: '120 completed roleplays in Hindi.',
            sourceRef: ANALYTICS_REF,
          },
        ],
      }),
    ),
  };
  const code = {
    knowledge: jest.fn(
      async (): Promise<Record<string, unknown>> => ({
        ok: true,
        catalog: [
          {
            kind: 'capability',
            repo: 'ally-be',
            name: 'Weekly report',
            detail: 'Supervisors get a weekly report by email.',
          },
        ],
        repoMaps: [],
      }),
    ),
    searchCode: jest.fn(
      async (): Promise<Record<string, unknown>> => ({ ok: true, results: [] }),
    ),
    searchMergedPulls: jest.fn(),
    wikiSearch: jest.fn(),
    wikiRead: jest.fn(),
  };
  const analyticsAgent = {
    askTotals: jest.fn(
      async (): Promise<Record<string, unknown>> => ({
        ok: true,
        lines: ['language: Hindi, people: 40'],
        sql: 'SELECT 1',
      }),
    ),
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
    undefined,
    research as never,
    code as never,
    analyticsAgent as never,
    undefined,
    opts.plans as never,
    opts.bugQuestions as never,
    opts.lessons as never,
    undefined,
    undefined,
    opts.metrics && ({ current: async () => opts.metrics } as never),
    opts.metrics && ({ ...shelfFake(), ...opts.shelf } as never),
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
    research,
    code,
    analyticsAgent,
    decisions,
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
        w.store.running,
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

  describe('12-23: plans saved from Claude Code', () => {
    const plans = () => ({
      importNew: jest.fn(async () => ({ copied: 0, skipped: [] })),
    });

    it('are not read with the Hub agent off, or with PRODUCT_HUB off for every product owner', async () => {
      for (const off of [{ on: false }, { hub: [] }]) {
        const p = plans();
        const w = world({ ...off, plans: p });
        await w.service.tick(new Date('2026-12-21T04:00:00Z'));
        await w.service.runNow(OWNER).catch(() => undefined);
        expect(p.importNew).not.toHaveBeenCalled();
      }
    });

    it('are copied in on every tick and before Run now; a failure never stops either', async () => {
      const p = plans();
      const w = world({ plans: p });
      await w.service.tick(new Date('2026-12-22T12:00:00Z'));
      expect(p.importNew).toHaveBeenCalledTimes(1);
      p.importNew.mockRejectedValue(new Error('GitHub is down'));
      await expect(
        w.service.tick(new Date('2026-12-22T12:15:00Z')),
      ).resolves.toBeDefined();
      await expect(w.service.runNow(OWNER)).resolves.toMatchObject({
        status: 'running',
      });
      expect(p.importNew).toHaveBeenCalledTimes(3);
    });

    describe('a note that looks like a bug (12-25)', () => {
      const bugs = () => ({
        advance: jest.fn(async () => undefined),
        answers: jest.fn(async () => new Map<string, string>()),
        takenUp: jest.fn(async () => new Set<string>()),
        afterRun: jest.fn(async () => undefined),
      });

      it('does nothing with the Hub agent or the Hub off', async () => {
        for (const off of [{ on: false }, { hub: [] }]) {
          const b = bugs();
          const w = world({ ...off, bugQuestions: b });
          await w.service.tick(new Date('2026-12-21T04:00:00Z'));
          await w.service.runNow(OWNER).catch(() => undefined);
          for (const f of Object.values(b)) expect(f).not.toHaveBeenCalled();
        }
      });

      it('sends what people said with the notes, and asks once the run is saved', async () => {
        const b = bugs();
        const w = world({ bugQuestions: b });
        const id = randomUUID();
        b.answers.mockResolvedValue(new Map([[id, 'not_bug']]));
        b.takenUp.mockResolvedValue(new Set([id]));
        w.notes.batch.mockResolvedValueOnce({
          notes: [
            {
              id,
              source: 'person',
              authorUserId: AUTHOR,
              authorName: 'Author',
              body: 'The export shows an error',
              createdAt: new Date(),
            },
          ],
          next: null,
        });
        const run = (await w.service.runNow(OWNER))!;
        expect(w.ai.start.mock.calls[0][0].notes[0]).toMatchObject({
          id,
          bugAnswer: 'not_bug',
          takenUp: true,
        });

        b.afterRun.mockRejectedValueOnce(new Error('db'));
        const out = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
          {
            runId: run.id,
            drafts: [],
            noteTopics: [
              { themeKey: 'x', title: 'Export', outcome: 'bug', noteIds: [id] },
            ],
          },
          w.ctxOf(run.id, 'x'),
        );
        // The question failing never costs the run its result.
        expect(out).toMatchObject({ ok: true });
        expect(b.afterRun).toHaveBeenCalledWith(
          [{ title: 'Export', noteIds: [id] }],
          [],
        );
      });
    });

    it('a packed plan says it is one, to the agent and to the gate; a note does not', async () => {
      const w = world({ plans: plans() });
      const plan = randomUUID();
      w.notes.batch.mockResolvedValueOnce({
        notes: [
          {
            id: plan,
            source: 'person',
            authorUserId: AUTHOR,
            authorName: 'Author',
            body: 'Trainers see who is stuck',
            createdAt: new Date(),
            plan: true,
          },
          {
            id: w.personNote,
            source: 'person',
            authorUserId: AUTHOR,
            authorName: 'Author',
            body: 'setup took forever',
            createdAt: new Date(),
          },
        ],
        next: null,
      } as never);
      await w.service.runNow(OWNER);
      const sent = w.posted[0].notes;
      expect(sent.find((n) => n.id === plan)).toMatchObject({
        source: 'person',
        plan: true,
      });
      expect(sent.find((n) => n.id === w.personNote)).not.toHaveProperty(
        'plan',
      );
      const refs: { id: string }[] =
        w.store.insertRun.mock.calls[0][0].inputRefs.notes;
      expect(refs.find((n) => n.id === plan)).toMatchObject({
        person: true,
        plan: true,
      });
      expect(refs.find((n) => n.id === w.personNote)).not.toHaveProperty(
        'plan',
      );
    });
  });

  describe('starting a run', () => {
    it('Run now reserves the cap, packs the inputs and signs read tools + submit_drafts only', async () => {
      const w = world();
      w.store.open = 16;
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
          'analytics',
          'codebase',
          'context_library',
          'ai_costs',
          'unused_code',
          'watch_list',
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
          GENERATOR_TOOLS.ANALYTICS,
          GENERATOR_TOOLS.ASK_ANALYTICS,
          GENERATOR_TOOLS.CODEBASE,
          GENERATOR_TOOLS.CONTEXT_LIBRARY,
          GENERATOR_TOOLS.RENEW_TOKEN,
          GENERATOR_TOOLS.SUBMIT,
        ].join(',')}`,
      );
      await expect(w.service.runNow(OWNER)).rejects.toThrow(/A run is going/);
    });

    it('a source switched off is neither packed nor in the token', async () => {
      const w = world();
      w.store.raw = {
        enabled: true,
        autoDraft: false,
        candidateCards: false,
        sources: { pm_agent: false, web: false },
      };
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

      w.store.raw = {
        enabled: true,
        autoDraft: false,
        candidateCards: false,
        sources: { roadmap_ideas: true },
      };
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
      w.store.open = 20;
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

    it('12-23: on another day, runs once when there is a new note, on a smaller cap, and never without one', async () => {
      const w = world();
      const tuesday = new Date('2026-12-22T04:00:00Z');
      expect((await w.service.tick(tuesday)).started).toBeNull();
      expect(w.store.runs).toHaveLength(0);
      w.store.newNotes = true;
      // Behind a running run it waits: today isn't used up.
      w.store.runs.push({ id: 'busy', status: 'running' } as any);
      expect((await w.service.tick(tuesday)).started).toBeNull();
      w.store.runs.pop();
      expect((await w.service.tick(tuesday)).started).toBeTruthy();
      expect(w.store.runs[0]).toMatchObject({
        trigger: 'new_notes',
        scheduledFor: '2026-12-22',
        capUsd: 1.5,
      });
      expect(w.posted[0].freshLook).toBe(false);
      w.store.runs[0].status = 'finished';
      await w.service.tick(new Date('2026-12-22T08:00:00Z'));
      expect(w.store.runs).toHaveLength(1);
      await w.service.tick(new Date('2026-12-23T04:00:00Z'));
      expect(w.store.runs).toHaveLength(2);
    });
  });

  describe('12-25: a least and a most a day', () => {
    // Wednesday, 11:30 IST.
    const NOW = new Date('2026-12-23T06:00:00Z');
    const short = () => world({ candidates: true, autoDraft: true });

    it('below the least, looks once more that day: everything again, further back, on the small cap', async () => {
      const w = short();
      expect((await w.service.tick(NOW)).started).toBeTruthy();
      expect(w.store.runs[0]).toMatchObject({
        trigger: 'daily_min',
        scheduledFor: '2026-12-23',
        capUsd: 1.5,
      });
      expect(w.posted[0]).toMatchObject({
        mode: 'candidates',
        freshLook: true,
        questionLimits: { min: 0, max: 5 },
      });
      const from = (w.notes.batch.mock.calls as any)[0][0].at as Date;
      expect(Math.round((Date.now() - from.getTime()) / 86_400_000)).toBe(240);
      w.store.runs[0].status = 'finished';
      expect((await w.service.tick(NOW)).started).toBeNull();
      expect(w.store.runs).toHaveLength(1);
    });

    it('does not look again once the least is reached, when it is 0, before the hour, or with no room to propose', async () => {
      const w = short();
      w.store.sent = 5;
      expect((await w.service.tick(NOW)).started).toBeNull();
      w.store.sent = 0;
      w.store.open = 20;
      expect((await w.service.tick(NOW)).started).toBeNull();
      w.store.open = 0;
      const early = new Date('2026-12-23T03:00:00Z');
      expect((await w.service.tick(early)).started).toBeNull();
      w.store.raw = { ...w.store.raw, minPerDay: 0 };
      expect((await w.service.tick(NOW)).started).toBeNull();
      expect(w.store.runs).toHaveLength(0);
    });

    it('drafts only what the day has left, and nothing at the most', async () => {
      const w = short();
      for (let n = 0; n < 4; n++)
        w.store.drafts.push({
          id: randomUUID(),
          themeKey: `t${n}`,
          title: `Theme ${n}`,
          summary: 's',
          state: 'candidate',
          card: { score: n },
          createdAt: new Date(),
        } as any);
      w.store.sent = 20;
      expect((await w.service.tick(NOW)).started).toBeNull();
      w.store.sent = 18;
      await w.service.tick(NOW);
      expect(w.posted[0].mode).toBe('draft_candidates');
      expect(w.posted[0].candidates).toHaveLength(2);
    });

    it('says why the day is short only when the agent has done looking', async () => {
      const w = short();
      (w.store as any).openCandidates = jest.fn(async () => []);
      (w.store as any).runs = w.store.runs;
      const listed = w.store.runs;
      const service = w.service as any;
      const today = () => service.today(OWNER, NOW);
      service.store.runs = Object.assign(async () => listed, {
        some: listed.some.bind(listed),
        find: listed.find.bind(listed),
        push: listed.push.bind(listed),
      });
      expect(await today()).toMatchObject({ sent: 0, min: 5, short: null });
      listed.push({
        id: 'look',
        trigger: 'daily_min',
        status: 'finished',
        startedAt: NOW,
        report: {
          dropped: [
            { themeKey: 'a', reason: 'already shipped, and nothing says more' },
            { themeKey: 'b', reason: 'already shipped, and nothing says more' },
            { themeKey: 'c', reason: 'mostly open Strategy questions: x' },
          ],
        },
      } as any);
      expect(await today()).toEqual({
        sent: 0,
        min: 5,
        max: 20,
        short: 'evidence',
        leftOut: [
          { kind: 'shipped', count: 2 },
          { kind: 'strategy_question', count: 1 },
        ],
      });
      w.store.open = 20;
      expect((await today()).short).toBe('waiting_full');
      w.store.sent = 5;
      expect((await today()).short).toBeNull();
      expect(await service.today(AUTHOR, NOW)).toBeNull();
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
        'scout',
        'carder',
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

    it('reads Analytics through the fixed totals only, and remembers the refs', async () => {
      const w = await started();
      const tool = w.tool(GENERATOR_TOOLS.ANALYTICS);
      const ctx = w.ctxOf(w.runId, 'x');
      const out = await tool.run(
        { figures: 'language_quality', range: '30d', languages: ['Hindi'] },
        ctx,
      );
      expect(w.research.run).toHaveBeenCalledWith(
        'analytics_language_quality',
        expect.objectContaining({ range: '30d', languages: ['Hindi'] }),
        w.runId,
      );
      expect(out).toMatchObject({
        ok: true,
        source: 'analytics',
        items: [{ sourceRef: ANALYTICS_REF }],
      });
      expect(w.store.runs[0].seenRefs).toContain(ANALYTICS_REF);
      // No other research tool, and nothing from the prototype, can be named.
      for (const figures of ['bug_reports', 'toString', undefined])
        await expect(tool.run({ figures }, ctx)).rejects.toMatchObject({
          reason: 'figures_required',
        });
      w.research.run.mockRejectedValueOnce(new Error('db down'));
      await expect(tool.run({ figures: 'usage' }, ctx)).rejects.toMatchObject({
        reason: 'analytics_failed',
      });
      (w.store.runs[0].settings as any).sources = {
        ...HUB_AGENT_DEFAULTS.sources,
        analytics: false,
      };
      await expect(tool.run({ figures: 'usage' }, ctx)).rejects.toMatchObject({
        reason: 'source_off',
      });
    });

    it('asks the Analytics Agent for totals: a cited answer, a limit, and no answer is a refusal', async () => {
      const w = await started();
      const tool = w.tool(GENERATOR_TOOLS.ASK_ANALYTICS);
      const ctx = w.ctxOf(w.runId, 'x');
      // The session has to know: it comes out of the same cap as its models.
      w.store.runs[0].toolSpendUsd = 0.06;
      const ask = (question?: string) => tool.run({ question }, ctx);
      const out = (await ask('How many learners practise in Hindi?')) as {
        source: string;
        items: { sourceRef: string; text: string }[];
      };
      expect(out).toMatchObject({ source: 'analytics', toolSpendUsd: 0.06 });
      expect(out.items[0].sourceRef).toMatch(/^analytics:ask:[0-9a-f]{16}$/);
      expect(out.items[0].text).toMatch(
        /^How many learners practise in Hindi\? Answer on .*: language: Hindi, people: 40\.$/,
      );
      expect(w.store.runs[0].seenRefs).toContain(out.items[0].sourceRef);
      await expect(ask()).rejects.toMatchObject({
        reason: 'question_required',
      });
      w.analyticsAgent.askTotals.mockResolvedValueOnce({
        ok: false,
        reason: 'it lists people',
      });
      await expect(ask('Who?')).rejects.toMatchObject({
        reason: 'analytics_cannot_answer',
      });
      w.analyticsAgent.askTotals.mockRejectedValueOnce(new Error('down'));
      await expect(ask('How many?')).rejects.toMatchObject({
        reason: 'analytics_cannot_answer',
      });
      w.analyticsAgent.askTotals.mockResolvedValueOnce({ ok: true, lines: [] });
      await expect(ask('How many?')).rejects.toMatchObject({
        reason: 'analytics_no_rows',
      });
      w.analyticsAgent.askTotals.mockResolvedValueOnce({
        ok: true,
        lines: ['period: Last 90 days, completed: 0, rate: none, people: 0'],
      });
      await expect(ask('How many finished?')).rejects.toMatchObject({
        reason: 'analytics_only_zeros',
      });
      for (let n = 5; n < GENERATOR_LIMITS.ANALYTICS_QUESTIONS_PER_RUN; n++)
        await ask(`How many in week ${n}?`);
      // The same question again is no new one: its answer is picked up.
      await ask('How many in week 5?');
      await expect(ask('How many more?')).rejects.toMatchObject({
        reason: 'analytics_question_limit',
      });
      (w.store.runs[0].settings as any).sources = {
        ...HUB_AGENT_DEFAULTS.sources,
        analytics: false,
      };
      await expect(ask('How many?')).rejects.toMatchObject({
        reason: 'source_off',
      });
    });

    it('looks up what Ally already has, and never reads a failed search as "not there"', async () => {
      const w = await started();
      const tool = w.tool(GENERATOR_TOOLS.CODEBASE);
      const ctx = w.ctxOf(w.runId, 'x');
      const ref = 'codebase:product/capability/ally-be/Weekly report';
      expect(
        await tool.run(
          { where: 'product', query: 'weekly report a@b.com' },
          ctx,
        ),
      ).toMatchObject({
        ok: true,
        source: 'codebase',
        items: [
          {
            sourceRef: ref,
            text: 'Supervisors get a weekly report by email.',
          },
        ],
      });
      expect(w.store.runs[0].seenRefs).toContain(ref);
      expect(String(w.code.knowledge.mock.calls[0])).not.toContain('a@b.com');

      const code = (q: string) => tool.run({ where: 'code', query: q }, ctx);
      expect(await code('weekly report')).toMatchObject({
        ok: true,
        items: [],
      });
      w.code.searchCode.mockResolvedValueOnce({
        ok: false,
        error: 'rate_limited',
      });
      await expect(code('weekly')).rejects.toMatchObject({
        reason: 'codebase_failed',
      });
      w.code.searchCode.mockRejectedValueOnce(new Error('down'));
      await expect(code('weekly')).rejects.toMatchObject({
        reason: 'codebase_failed',
      });
      for (const where of ['repo', 'toString', undefined])
        await expect(
          tool.run({ where, query: 'x' }, ctx),
        ).rejects.toMatchObject({ reason: 'where_required' });
      await expect(code('')).rejects.toMatchObject({
        reason: 'query_required',
      });
      // GitHub's search budget is shared with the interviews.
      for (let n = 3; n < GENERATOR_LIMITS.CODEBASE_SEARCHES_PER_RUN; n++)
        await code('weekly');
      await expect(code('weekly')).rejects.toMatchObject({
        reason: 'codebase_search_limit',
      });
      expect(
        await tool.run({ where: 'product', query: 'weekly' }, ctx),
      ).toMatchObject({ ok: true });
      (w.store.runs[0].settings as any).sources = {
        ...HUB_AGENT_DEFAULTS.sources,
        codebase: false,
      };
      await expect(code('weekly')).rejects.toMatchObject({
        reason: 'source_off',
      });
    });

    it('searches the Context Library, and never reads a failed search as an empty one', async () => {
      const w = await started();
      const tool = w.tool(GENERATOR_TOOLS.CONTEXT_LIBRARY);
      const ctx = w.ctxOf(w.runId, 'x');
      const search = (queries: unknown) => tool.run({ queries }, ctx);
      w.research.run.mockResolvedValue({
        ok: true,
        items: [
          {
            sourceRef: 'context:FP-0001',
            title: 'Context Library FP-0001: Made up',
            text: 'A made-up principle.',
          },
        ],
      });
      expect(
        await search(['feedback after practice a@b.com', 'skipping']),
      ).toMatchObject({
        ok: true,
        source: 'context_library',
        items: [{ sourceRef: 'context:FP-0001', text: 'A made-up principle.' }],
      });
      expect(w.store.runs[0].seenRefs).toContain('context:FP-0001');
      const calls = w.research.run.mock.calls as any[][];
      const [name, input] = calls[calls.length - 1];
      expect(name).toBe('context_library_search');
      expect(input.queries).toHaveLength(2);
      expect(JSON.stringify(input)).not.toContain('a@b.com');

      await expect(search([])).rejects.toMatchObject({
        reason: 'queries_required',
      });
      w.research.run.mockResolvedValueOnce({ ok: false, error: 'down' });
      await expect(search(['x'])).rejects.toMatchObject({
        reason: 'context_library_failed',
      });
      w.research.run.mockRejectedValueOnce(new Error('down'));
      await expect(search(['x'])).rejects.toMatchObject({
        reason: 'context_library_failed',
      });
      for (let n = 3; n < GENERATOR_LIMITS.CONTEXT_SEARCHES_PER_RUN; n++)
        await search(['x']);
      await expect(search(['x'])).rejects.toMatchObject({
        reason: 'context_library_search_limit',
      });
      (w.store.runs[0].settings as any).sources = {
        ...HUB_AGENT_DEFAULTS.sources,
        context_library: false,
      };
      await expect(search(['x'])).rejects.toMatchObject({
        reason: 'source_off',
      });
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
        title: 'A thing from one bug finding only',
        signals: [good.signals[1]],
        claims: [{ section: 'problem', text: 'x', signalRefs: ['s2'] }],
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

    it('asks one person at a time: the next on the list after the working days, then nobody new', async () => {
      const w = world();
      w.store.roles = testJobs({
        answers_opportunity_case: [
          { kind: 'person', userId: EXPERT },
          { kind: 'person', userId: OWNER },
        ],
      });
      const q = {
        id: 'q1',
        text: 'Q?',
        proposedAnswers: ['a', 'b'],
        askedAt: '2026-12-04T05:00:00Z',
        status: 'asked',
        holders: [AUTHOR],
        recipients: [{ userId: AUTHOR, why: 'author' }],
        passes: [],
        answer: null,
      };
      w.store.drafts.push({
        id: 'd1',
        state: 'asking',
        questions: [q],
      } as never);
      const holders = () =>
        w.store.drafts.find((d) => d.id === 'd1')!.questions[0].holders;
      // Friday morning: Tuesday morning is two working days on.
      expect(await w.service.askNext(new Date('2026-12-08T04:00:00Z'))).toBe(0);
      // The expert can't open the Hub, so the product owner is next.
      expect(await w.service.askNext(new Date('2026-12-08T06:00:00Z'))).toBe(1);
      expect(holders()).toEqual([AUTHOR, OWNER]);
      expect(await w.service.askNext(new Date('2026-12-09T06:00:00Z'))).toBe(0);
      expect(await w.service.askNext(new Date('2026-12-20T06:00:00Z'))).toBe(0);
      expect(holders()).toEqual([AUTHOR, OWNER]);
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

  describe('pieces 8-9: candidate cards', () => {
    const card = (
      w: ReturnType<typeof world>,
      over: Record<string, any> = {},
    ) => ({
      themeKey: 'setup',
      title: 'Shorter first-run setup',
      problem: 'Setup takes too long for new counsellors.',
      why: 'New counsellors give up before their first session.',
      size: 'A few weeks for one team',
      evidence: '1 note from 1 person',
      labels: [],
      bucket: 'lane',
      laneId: 'b1',
      score: 2.5,
      signals: [
        {
          ref: 's1',
          source: 'notes',
          sourceRef: `note:${w.personNote}`,
          noteId: w.personNote,
          quote: 'setup took forever',
        },
      ],
      ...over,
    });

    function laneWorld(opts: Parameters<typeof world>[0] = {}) {
      const w = world({ candidates: true, ...opts });
      (w.service as any).strategy.statements = jest.fn(async () => ({
        version: 1,
        statements: [
          {
            id: 'b1',
            section: 'Bets',
            sectionKey: 'bets',
            status: 'decided',
            statement: 'Win onboarding',
          },
          {
            id: 'b2',
            section: 'Bets',
            sectionKey: 'bets',
            status: 'hypothesis',
            statement: 'Try Hindi first',
          },
          {
            id: 'm1',
            section: 'Measures',
            sectionKey: 'measures',
            status: 'hypothesis',
            statement: 'NPS 40',
          },
          {
            id: 'n1',
            section: "Won't do",
            sectionKey: 'non_goals',
            status: 'decided',
            statement: 'No leaderboards',
          },
          {
            id: 'c1',
            section: 'Challenge',
            sectionKey: 'challenge',
            status: 'decided',
            statement: 'x',
          },
        ],
      }));
      return w;
    }

    it('a weekly run asks for candidates with the goal spec, the split and the weights', async () => {
      const w = laneWorld();
      const run = (await w.service.runNow(OWNER))!;
      const body = w.posted[0];
      expect(body.mode).toBe('candidates');
      expect(body.goalSpec!.lanes.map((l) => l.id)).toEqual(['b1', 'b2']);
      expect(body.goalSpec!.nonGoals).toEqual([
        { id: 'n1', statement: 'No leaderboards' },
      ]);
      expect(body.bucketShares).toEqual({
        lane: 0.6,
        emerging: 0.3,
        wildcard: 0.1,
      });
      expect(body.maxCandidates).toBe(15);
      expect(
        w.store.runs.find((r) => r.id === run.id)!.inputRefs.laneIds,
      ).toEqual(['b1', 'b2']);
    });

    it('hypothesis bets stay out of the lanes when Settings says so', async () => {
      const w = laneWorld();
      w.store.raw = { enabled: true, laneHypotheses: false };
      await w.service.runNow(OWNER);
      expect(w.posted[0].goalSpec!.lanes.map((l) => l.id)).toEqual(['b1']);
    });

    it('a full draft queue does not hold up a candidates run, and waiting cards stay when it starts', async () => {
      const w = laneWorld();
      w.store.open = 5;
      w.store.drafts.push({
        id: 'old',
        state: 'candidate',
        reaction: null,
      } as any);
      const run = await w.service.runNow(OWNER);
      expect(run!.status).toBe('running');
      expect(w.store.drafts[0].state).toBe('candidate');
    });

    it('cards wait until answered: a new card on the same theme replaces the old, and at most 15 wait (12-22)', async () => {
      const w = laneWorld();
      const waitingCard = (id: string, themeKey: string, score: number) =>
        ({
          id,
          themeKey,
          state: 'candidate',
          reaction: null,
          card: { score },
        }) as any;
      // 14 weak cards on other themes, plus one on 'setup' that the run proposes again.
      for (let i = 0; i < 14; i += 1)
        w.store.drafts.push(waitingCard(`weak-${i}`, `t${i}`, 0.5));
      w.store.drafts.push(waitingCard('old-setup', 'setup', 9));
      const run = (await w.service.runNow(OWNER))!;
      const out = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.1,
          drafts: [],
          candidates: [card(w, { score: 2.5 })],
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      expect(out.ok).toBe(true);
      const state = (id: string) =>
        w.store.drafts.find((d) => d.id === id)!.state;
      // Same theme: the fresh card replaces the old one, whatever the scores.
      expect(state('old-setup')).toBe('lapsed');
      const open = w.store.drafts.filter(
        (d) => d.state === 'candidate' && !d.reaction,
      );
      expect(open).toHaveLength(15);
      expect(open.some((d) => d.themeKey === 'setup')).toBe(true);
      const r = w.store.runs.find((x) => x.id === run.id)!;
      expect((r.report as any).waiting).toEqual({
        before: 15,
        replaced: 1,
        retired: 0,
        notWritten: 0,
      });
    });

    it('a tick asking again for this week’s run keeps the cards a run just wrote (prod 12-21)', async () => {
      const w = laneWorld();
      // This week's scheduled run already happened (03:30 IST slot)…
      await w.service.tick(new Date('2026-12-21T04:00:00Z'));
      expect(w.store.runs).toHaveLength(1);
      w.store.runs[0].status = 'finished';
      // …then a Run now wrote cards…
      w.store.drafts.push({
        id: 'fresh',
        state: 'candidate',
        reaction: null,
      } as any);
      // …and the next ticks find the week's run already there: nothing lapses.
      await w.service.tick(new Date('2026-12-21T10:15:00Z'));
      await w.service.tick(new Date('2026-12-22T10:15:00Z'));
      expect(w.store.runs).toHaveLength(1);
      expect(w.store.drafts.find((d) => d.id === 'fresh')!.state).toBe(
        'candidate',
      );
      expect(w.store.lapseCandidates).not.toHaveBeenCalled();
    });

    it('writes the candidates that pass the gate and refuses lanes and signals not in the run', async () => {
      const w = laneWorld();
      const run = (await w.service.runNow(OWNER))!;
      const out = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.1,
          drafts: [],
          candidates: [
            card(w),
            card(w, {
              themeKey: 'x',
              title: 'Unknown lane here',
              laneId: 'zz',
            }),
            card(w, {
              themeKey: 'y',
              title: 'Made up note signal',
              signals: [
                {
                  ref: 'a',
                  source: 'notes',
                  sourceRef: 'note:nope',
                  noteId: randomUUID(),
                },
              ],
            }),
            card(w, { themeKey: 'z', title: 'Missing why field', why: '' }),
          ],
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      expect(out.ok).toBe(true);
      expect((out.accepted as unknown[]).length).toBe(1);
      expect(
        (out.dropped as { reason: string }[]).map((d) => d.reason),
      ).toEqual([
        'a lane that was not in the run',
        'a note that was not in the run',
        'a candidate card without why it matters, its size or its evidence',
      ]);
      const r = w.store.runs.find((x) => x.id === run.id)!;
      expect(r.stopReason).toBe('candidates_written');
      expect((r.report as any).buckets).toEqual({ lane: 1 });
      // The signal remembers who wrote the note, so the draft can ask them later.
      const id = (out.accepted as { draftId: string }[])[0].draftId;
      expect((await w.store.signals(id))[0].authorUserId).toBe(AUTHOR);
    });

    async function withCandidate(opts: Parameters<typeof world>[0] = {}) {
      const w = laneWorld(opts);
      const run = (await w.service.runNow(OWNER))!;
      const out = await w
        .tool(GENERATOR_TOOLS.SUBMIT)
        .run(
          { runId: run.id, spendUsd: 0.1, drafts: [], candidates: [card(w)] },
          w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
        );
      const id = (out.accepted as { draftId: string }[])[0].draftId;
      return { ...w, id };
    }

    it('shows the cards to the product owners only, never the bucket', async () => {
      const w = await withCandidate();
      const mine = await w.service.candidatesFor(OWNER);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        title: 'Shorter first-run setup',
        why: 'New counsellors give up before their first session.',
        evidence: '1 note from 1 person',
      });
      expect(JSON.stringify(mine[0])).not.toContain('lane');
      expect(await w.service.candidatesFor(AUTHOR)).toEqual([]);
      await expect(
        w.service.react(AUTHOR, w.id, { reaction: 'up' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('a 👎 needs a reason, is kept once, and is feedback for the next run', async () => {
      const w = await withCandidate();
      await expect(
        w.service.react(OWNER, w.id, { reaction: 'down' }),
      ).rejects.toThrow('Say why');
      const out = await w.service.react(OWNER, w.id, {
        reaction: 'down',
        reason: 'too_small',
        note: 'Fold it into onboarding',
      });
      expect(out.state).toBe('declined');
      await expect(
        w.service.react(OWNER, w.id, { reaction: 'up' }),
      ).rejects.toBeInstanceOf(ConflictException);
      await w.service.runNow(OWNER);
      const fb = w.posted[1].feedback.find((f) => f.generatedDraftId === w.id)!;
      expect(fb.feedback).toBe(
        'Candidate "Shorter first-run setup" was turned down: too small. Fold it into onboarding',
      );
      expect(w.store.runs[1].inputRefs.decisionIds).toContain(w.id);
    });

    it('a 👍 starts a drafting run with the card and its signals, and the draft lands on the card', async () => {
      const w = await withCandidate();
      const out = await w.service.react(OWNER, w.id, { reaction: 'up' });
      expect(out.drafting).toBe(true);
      const body = w.posted[1];
      expect(body.mode).toBe('draft_candidates');
      expect(body.maxDrafts).toBe(1);
      expect(body.candidates).toEqual([
        expect.objectContaining({
          draftId: w.id,
          themeKey: 'setup',
          bucket: 'lane',
          laneId: 'b1',
          signals: [
            expect.objectContaining({ ref: 's1', authorUserId: AUTHOR }),
          ],
        }),
      ]);
      const run = w.store.runs[1];
      // Written before: what was asked about that text and never answered goes with it.
      const before = w.store.drafts.find((x) => x.id === w.id)!;
      before.questions = [
        { id: 'open', status: 'asked', holders: [], recipients: [] },
        { id: 'told', status: 'answered', holders: [], recipients: [] },
      ] as any;
      const res = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.2,
          drafts: [
            {
              themeKey: 'setup',
              candidateDraftId: w.id,
              title: 'Shorter first-run setup',
              summary: 'Setup is slow. A counsellor says so.',
              prd,
              // One signal is below the weekly bar, but the owner chose it.
              signals: [
                {
                  ref: 's1',
                  source: 'notes',
                  sourceRef: `note:${w.personNote}`,
                  noteId: w.personNote,
                  quote: 'setup took forever',
                },
              ],
              claims: [
                { section: 'problem', text: 'Slow', signalRefs: ['s1'] },
              ],
              questions: [],
              reviewer: {
                supported: true,
                notDuplicate: true,
                fitsStrategy: false,
                notes: '',
              },
            },
          ],
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      expect(res.accepted).toEqual([{ themeKey: 'setup', draftId: w.id }]);
      const d = w.store.drafts.find((x) => x.id === w.id)!;
      expect(d.state).toBe('with_owner');
      expect(d.questions.map((q) => q.id)).toEqual(['told']);
      expect(w.store.sentToOwners).toEqual([w.id]);
    });

    it('a 👍 card from a saved plan is sent as one, so it still meets the bar when drafted', async () => {
      const w = await withCandidate();
      const own = await w.store.signals(w.id);
      w.store.signals.mockResolvedValue(
        own.map((x: object) => ({ ...x, notePlan: true })),
      );
      await w.service.react(OWNER, w.id, { reaction: 'up' });
      expect(w.posted[1].candidates![0].signals[0].plan).toBe(true);
    });

    it('a 👍 candidate the run did not draft says why', async () => {
      const w = await withCandidate();
      await w.service.react(OWNER, w.id, { reaction: 'up' });
      const run = w.store.runs[1];
      await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.2,
          drafts: [],
          report: {
            dropped: [{ themeKey: 'setup', reason: 'nothing to say' }],
          },
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      const d = w.store.drafts.find((x) => x.id === w.id)!;
      expect(d.state).toBe('dropped');
      expect(d.dropReason).toBe('nothing to say');
    });

    it('12-25: a 👍 candidate nothing judged is not refused, and goes back in line', async () => {
      const w = await withCandidate();
      await w.service.react(OWNER, w.id, { reaction: 'up' });
      const run = w.store.runs[1];
      await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.2,
          drafts: [],
          report: {
            dropped: [
              {
                themeKey: 'setup',
                reason: 'not reviewed (the run was stopped)',
              },
            ],
          },
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      expect(w.store.drafts.find((x) => x.id === w.id)!.state).toBe(
        'candidate',
      );
      expect(w.store.putBackStranded).toHaveBeenCalled();
    });

    it('a 👍 while a run is going waits for the next tick', async () => {
      const w = await withCandidate();
      w.store.runs.push({ id: 'busy', status: 'running' } as any);
      const out = await w.service.react(OWNER, w.id, { reaction: 'up' });
      expect(out.drafting).toBe(false);
      w.store.runs.pop();
      const t = await w.service.tick(new Date('2026-12-16T06:00:00Z'));
      expect(t.started).toBeTruthy();
      expect(w.posted[w.posted.length - 1].mode).toBe('draft_candidates');
    });

    it('12-23: a 👍 is still drafted on Monday after the weekly run', async () => {
      const w = await withCandidate();
      w.store.runs.push({
        id: 'weekly',
        status: 'finished',
        trigger: 'schedule',
        scheduledFor: '2026-12-21',
      } as any);
      w.store.runs.push({ id: 'busy', status: 'running' } as any);
      await w.service.react(OWNER, w.id, { reaction: 'up' });
      w.store.runs.pop();
      await w.service.tick(new Date('2026-12-21T06:00:00Z'));
      expect(w.posted[w.posted.length - 1].mode).toBe('draft_candidates');
    });

    describe('12-24: one decision (the agent picks and drafts by itself)', () => {
      const auto = async () => {
        const w = await withCandidate();
        w.store.raw = { ...w.store.raw, autoDraft: true };
        return w;
      };
      const TICK = new Date('2026-12-16T06:00:00Z');

      it('shows nobody a card, and drafts its own pick on the next tick', async () => {
        const w = await auto();
        expect(await w.service.candidatesFor(OWNER)).toEqual([]);
        expect(await w.service.candidateCount(OWNER)).toBe(0);
        await w.service.tick(TICK);
        const body = w.posted[w.posted.length - 1];
        expect(body.mode).toBe('draft_candidates');
        expect(body.ownerChosen).toBe(false);
        expect(body.candidates!.map((c) => c.draftId)).toEqual([w.id]);
        // Nobody's 👍: it must never read as a person's.
        expect(w.store.drafts.find((d) => d.id === w.id)!.reactedBy).toBeNull();
      });

      it('picks the best score first, only as many as there is room for', async () => {
        const w = await auto();
        const first = w.store.drafts.find((d) => d.id === w.id)!;
        const better = {
          ...first,
          id: randomUUID(),
          themeKey: 'better',
          card: { ...(first.card as any), score: 99 },
        };
        w.store.drafts.push(better as any);
        w.store.raw = { ...w.store.raw, maxPerDay: 20, queueMax: 1 };
        await w.service.tick(TICK);
        expect(
          w.posted[w.posted.length - 1].candidates!.map((c) => c.draftId),
        ).toEqual([better.id]);
        expect(first.reaction ?? null).toBeNull();
      });

      it('sends a draft to the product owner with its question still open, and the person can still answer', async () => {
        const w = await auto();
        const d = w.store.drafts.find((x) => x.id === w.id)!;
        Object.assign(d, {
          state: 'asking',
          reaction: 'up',
          questions: [
            {
              id: 'q1',
              text: 'Which step is slow?',
              proposedAnswers: [],
              status: 'asked',
              answer: null,
              askedAt: new Date().toISOString(),
              holders: [AUTHOR],
              recipients: [{ userId: AUTHOR, why: 'note' }],
            },
          ],
        });
        await w.service.advanceDrafts(TICK);
        expect(d.state).toBe('with_owner');
        expect(await w.service.questionsFor(AUTHOR)).toHaveLength(1);
        // The owner reads it on the draft they decide, not as a second card.
        d.questions[0].holders = [AUTHOR, OWNER];
        expect(await w.service.questionsFor(OWNER)).toHaveLength(0);
        await w.service.answer(AUTHOR, d.id, 'q1', { text: 'The mic step' });
        expect(d.questions[0].status).toBe('answered');
        expect(d.state).toBe('with_owner');
      });
    });

    describe('12-25: asks a person before an idea is dropped', () => {
      const HELPER = 7;
      const lessons = () => ({
        active: jest.fn(async (): Promise<any[]> => []),
        removedTexts: jest.fn(async (): Promise<string[]> => []),
        learn: jest.fn(async (x: any[]) => x.length),
        care: jest.fn(async () => 0),
      });

      /** One picked idea, and a way to hand in what the run made of it. */
      async function picked(opts: Parameters<typeof world>[0] = {}) {
        const w = await withCandidate({
          hub: [OWNER, AUTHOR, HELPER],
          ...opts,
        });
        await w.service.react(OWNER, w.id, { reaction: 'up' });
        const idea = w.store.drafts.find((x) => x.id === w.id)!;
        const submit = async (input: Record<string, unknown>) => {
          const run = w.store.runs[w.store.runs.length - 1];
          await w
            .tool(GENERATOR_TOOLS.SUBMIT)
            .run(
              { runId: run.id, spendUsd: 0.1, drafts: [], ...input },
              w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
            );
          return run;
        };
        const held = (over: Record<string, unknown> = {}, q = {}) => ({
          candidateDraftId: w.id,
          title: 'Shorter first-run setup',
          summary: '',
          prd: {},
          claims: [],
          signals: [],
          questions: [
            {
              text: 'Who else has seen this?',
              proposedAnswers: ['Others too', 'Only me'],
              recipients: [{ userId: AUTHOR, why: 'author' }],
              ...q,
            },
          ],
          waiting: {
            kind: 'evidence',
            understood: 'Setup is slow.',
            missing: 'Only one person has said so.',
            unsure: [],
          },
          ...over,
        });
        const again = async () => {
          await w.service.tick(new Date('2026-12-23T06:00:00Z'));
          return w.posted[w.posted.length - 1];
        };
        return { ...w, idea, submit, held, again };
      }

      it('waits with its writer, is no proposal meanwhile, and goes on with the answer', async () => {
        const w = await picked();
        expect(w.posted[1].askLimits).toEqual({ perIdea: 2, perRun: 3 });
        const run = await w.submit({ held: [w.held()] });
        expect(w.idea.state).toBe('waiting');
        expect(w.idea.questions[0]).toMatchObject({
          kind: 'evidence',
          holders: [AUTHOR],
        });
        expect(run.report).toMatchObject({
          written: [],
          held: [{ draftId: w.id, kind: 'evidence' }],
        });
        expect(w.store.sentToOwners).toEqual([]);

        const seen = await w.service.draft(AUTHOR, w.id);
        expect(seen.waiting).toMatchObject({
          missing: 'Only one person has said so.',
        });
        expect(seen.questions[0]).toMatchObject({
          mine: true,
          askedBefore: [],
        });
        await expect(w.service.draft(HELPER, w.id)).rejects.toThrow();

        const q = w.idea.questions[0].id;
        await w.service.answer(AUTHOR, w.id, q, { chosen: 0 });
        expect(w.idea.state).toBe('candidate');
        expect((await w.service.draft(AUTHOR, w.id)).waiting).toMatchObject({
          understood: 'Setup is slow.',
        });
        const next = await w.again();
        expect(next.candidates![0].answers).toEqual([
          expect.objectContaining({
            questionId: q,
            kind: 'evidence',
            answer: 'Others too',
            userId: AUTHOR,
            ownNote: true,
          }),
        ]);
      });

      it('"I don\'t know" asks the next person at once; with nobody left the idea is set aside', async () => {
        const w = await picked();
        await w.submit({ held: [w.held()] });
        const q = w.idea.questions[0].id;
        await expect(w.service.unsure(HELPER, w.id, q)).rejects.toThrow();
        expect(await w.service.unsure(AUTHOR, w.id, q)).toEqual({
          passedTo: { userId: OWNER, name: `P${OWNER}` },
        });
        const seen = await w.service.draft(AUTHOR, w.id);
        expect(seen.questions[0].askedBefore).toEqual([
          { userId: AUTHOR, name: `P${AUTHOR}`, at: expect.any(String) },
        ]);
        expect(seen.questions[0].mine).toBe(false);
        expect(await w.service.unsure(OWNER, w.id, q)).toEqual({
          passedTo: null,
        });
        expect(w.idea.state).toBe('lapsed');
        expect(w.idea.questions[0].status).toBe('expired');
      });

      it('nobody answering in time ends the same way', async () => {
        const w = await picked({ hub: [OWNER, AUTHOR] });
        await w.submit({ held: [w.held()] });
        const later = (days: number) =>
          new Date(Date.now() + days * 24 * 3600 * 1000);
        await w.service.askNext(later(10));
        expect(w.idea.questions[0].holders).toEqual([AUTHOR, OWNER]);
        expect(w.idea.state).toBe('waiting');
        await w.service.askNext(later(20));
        expect(w.idea.state).toBe('lapsed');
      });

      it('passes over someone with two questions today, and waits when only they are left', async () => {
        const w = await picked();
        w.store.given = new Map([[AUTHOR, 2]]);
        await w.submit({ held: [w.held()] });
        expect(w.idea.questions[0].holders).toEqual([OWNER]);

        const busy = await picked();
        busy.store.given = new Map([
          [AUTHOR, 2],
          [OWNER, 2],
        ]);
        await busy.submit({ held: [busy.held()] });
        expect(busy.idea.state).toBe('waiting');
        expect(busy.idea.questions[0].holders).toEqual([]);
        busy.store.given = new Map();
        await busy.service.askNext(new Date());
        expect(busy.idea.questions[0].holders).toEqual([AUTHOR]);
        expect(busy.idea.state).toBe('waiting');
      });

      it('never asks who else has seen it of the person who wrote it', async () => {
        const w = await picked();
        await w.submit({ held: [w.held({}, { recipients: [] })] });
        expect(w.idea.questions[0].holders).toEqual([OWNER]);
      });

      it('asks two questions at most, and not the same one again', async () => {
        const w = await picked();
        await w.submit({ held: [w.held()] });
        const answer = async () => {
          const open = w.idea.questions.find((x) => x.status === 'asked')!;
          await w.service.answer(AUTHOR, w.id, open.id, { text: 'Some' });
          await w.again();
        };
        await answer();
        await w.submit({ held: [w.held()] });
        expect(w.idea.state).toBe('dropped');

        const x = await picked();
        const other = (text: string) =>
          x.held({ waiting: { kind: 'goal', missing: 'The goal.' } }, { text });
        await x.submit({ held: [x.held()] });
        for (const text of ['What for?', 'And why?']) {
          const open = x.idea.questions.find((y) => y.status === 'asked')!;
          await x.service.answer(AUTHOR, x.id, open.id, { text: 'Some' });
          await x.again();
          await x.submit({ held: [other(text)] });
        }
        expect(x.idea.questions).toHaveLength(2);
        expect(x.idea.state).toBe('dropped');
      });

      it("an idea past the run's questions goes back in line", async () => {
        const w = await picked();
        await w.submit({
          report: {
            dropped: [
              {
                themeKey: 'setup',
                reason: 'waits to ask: enough questions in one run',
              },
            ],
          },
        });
        expect(w.idea.state).toBe('candidate');
        expect(w.idea.draftRunId).toBeNull();
      });

      async function answered(text: string) {
        const w = await picked();
        await w.submit({ held: [w.held()] });
        const q = w.idea.questions[0].id;
        await w.service.answer(AUTHOR, w.id, q, { text });
        await w.again();
        const stop = (over = {}) => ({
          candidateDraftId: w.id,
          kind: 'not_a_problem',
          questionId: q,
          ...over,
        });
        return { ...w, q, stop };
      }

      it('stops on a clear answer: set aside, and nobody rejected it', async () => {
        const w = await answered('That was a one-off');
        const run = await w.submit({ stopped: [w.stop()] });
        expect(w.idea.state).toBe('lapsed');
        expect(w.idea.dropReason).toBe(`stopped:not_a_problem:${w.q}:`);
        expect(run.report).toMatchObject({ written: [], dropped: [] });
      });

      it('checks the item it is the same as: one released since is new evidence', async () => {
        const w = await answered('Same as the voice notes one');
        const code = 'OPP-0001';
        (w.store.oppRows[0] as any).stage = 'released';
        await w.submit({
          stopped: [w.stop({ kind: 'same_as', opportunityCode: code })],
        });
        expect(w.idea.state).toBe('candidate');
        (w.store.oppRows[0] as any).stage = 'active';
        await w.again();
        await w.submit({
          stopped: [w.stop({ kind: 'same_as', opportunityCode: code })],
        });
        expect(w.idea.dropReason).toBe(`stopped:same_as:${w.q}:${code}`);
      });

      it('an idea that comes back brings what people said before', async () => {
        const w = await withCandidate();
        w.store.earlier = [
          {
            id: 'old-q',
            kind: 'evidence',
            text: 'Who else?',
            proposedAnswers: [],
            recipients: [],
            holders: [AUTHOR],
            status: 'answered',
            answer: {
              text: 'It was a one-off',
              chosen: null,
              userId: AUTHOR,
              name: 'P3',
              at: '2026-12-01T00:00:00Z',
            },
            passes: [],
            askedAt: '2026-12-01T00:00:00Z',
          },
        ];
        await w.service.react(OWNER, w.id, { reaction: 'up' });
        expect(w.posted[1].candidates![0].answers).toHaveLength(1);
        // The gate knows the answer, so the write-up may cite it.
        const refs = w.store.runs[1].inputRefs as any;
        expect(refs.answers).toEqual({
          [`draft_answer:${w.id}:old-q`]: null,
        });
      });

      it('sends the lessons without where they came from, and saves the new ones', async () => {
        const port = lessons();
        port.active.mockResolvedValue([
          { id: 'l1', text: 'Be brief.', from: 'rejected', about: 'A title' },
        ]);
        port.removedTexts.mockResolvedValue(['Never this.']);
        const w = await picked({ lessons: port });
        expect(w.posted[1]).toMatchObject({
          lessons: [{ id: 'l1', text: 'Be brief.', from: 'rejected' }],
          removedLessons: ['Never this.'],
          useLessons: true,
        });
        expect(JSON.stringify(w.posted[1])).not.toContain('A title');
        await w.submit({
          lessons: [
            {
              text: 'Say who has it.',
              from: 'answered',
              candidateDraftId: w.id,
            },
            { text: 'x'.repeat(300), from: 'answered' },
          ],
        });
        expect(port.learn).toHaveBeenCalledWith([
          {
            text: 'Say who has it.',
            from: 'answered',
            draftId: w.id,
            replaces: [],
          },
        ]);
      });

      it('sends how a lesson did once enough was decided, and saves what the run made of it', async () => {
        const [A, B] = ['a', 'b'].map(
          (c) => `${c.repeat(8)}-0000-4000-8000-000000000000`,
        );
        const port = lessons();
        const old = { from: 'rejected', createdAt: '2020-01-01T00:00:00Z' };
        port.active.mockResolvedValue([
          {
            id: A,
            text: 'Be brief.',
            ...old,
            lookedAt: '2020-01-02T00:00:00Z',
          },
          { id: B, text: 'Be long.', ...old, lookedAt: null, pinned: true },
        ]);
        const w = await picked({ lessons: port });
        expect(w.posted[1].lessons).toEqual([
          { id: A, text: 'Be brief.', from: 'rejected' },
          {
            id: B,
            text: 'Be long.',
            from: 'rejected',
            pinned: true,
            unchecked: true,
          },
        ]);
        port.care.mockRejectedValue(new Error('down'));
        const change = {
          ids: [A],
          kind: 'against',
          text: 'Say more.',
          count: 2,
          of: 3,
        };
        await w.submit({
          lessonChanges: [change, { ids: ['x'], kind: 'same' }],
          lessonsLookedAt: [A, 'x'],
          lessons: [{ text: 'Say who.', from: 'answered' }],
        });
        expect(port.care).toHaveBeenCalledWith([change], [A], expect.any(Date));
        // Saving the changes failed: what it learned is still saved.
        expect(port.learn).toHaveBeenCalledTimes(1);
      });

      it("lessons that can't be read never stop a run", async () => {
        const port = lessons();
        port.active.mockRejectedValue(new Error('down'));
        const w = await picked({ lessons: port });
        expect(w.posted[1].lessons).toBeUndefined();
        expect(w.posted[1].candidates).toHaveLength(1);
      });

      it('leaves decisions made while testing out of the feedback', async () => {
        const w = laneWorld();
        const f = (decisionId: string, title: string, feedback: string) => ({
          decisionId,
          origin: 'agent',
          title,
          feedback,
          decidedAt: new Date(),
        });
        w.store.tests = new Set(['d3']);
        w.decisions.rejectionFeedbackSince.mockResolvedValue([
          f('d1', 'Real', 'Too vague'),
          f('d2', 'Old', '[TEST] too vague'),
          f('d3', 'On a test note', 'Too vague'),
        ] as never);
        await w.service.runNow(OWNER);
        expect(w.posted[0].feedback.map((x) => x.decisionId)).toEqual(['d1']);
      });

      it('sends examples only when there are at least two', async () => {
        const w = await withCandidate();
        const one = { title: 'A', summary: 's', prd: {}, edited: [] };
        w.store.accepted = [one];
        await w.service.react(OWNER, w.id, { reaction: 'up' });
        expect(w.posted[1].examples).toBeUndefined();
        const x = await withCandidate();
        x.store.accepted = [one, { ...one, title: 'Something else' }];
        await x.service.react(OWNER, x.id, { reaction: 'up' });
        expect(x.posted[1].examples).toHaveLength(2);
      });

      it('"I don\'t know" on a proposal with nobody left lets it go on without the answer', async () => {
        const w = await withCandidate({ hub: [OWNER, AUTHOR] });
        const d = w.store.drafts.find((x) => x.id === w.id)!;
        Object.assign(d, {
          state: 'asking',
          reaction: 'up',
          questions: [
            {
              id: 'q1',
              text: 'Which step is slow?',
              proposedAnswers: ['One', 'Two'],
              status: 'asked',
              answer: null,
              askedAt: new Date().toISOString(),
              holders: [AUTHOR],
              passes: [],
              recipients: [{ userId: AUTHOR, why: 'author' }],
            },
          ],
        });
        expect(await w.service.unsure(AUTHOR, d.id, 'q1')).toEqual({
          passedTo: null,
        });
        expect(d.state).toBe('with_owner');
      });
    });

    it('later keeps the card out of the list without a reason', async () => {
      const w = await withCandidate();
      expect(
        (await w.service.react(OWNER, w.id, { reaction: 'later' })).state,
      ).toBe('later');
      expect(await w.service.candidatesFor(OWNER)).toEqual([]);
    });
  });
});

describe('The shelf', () => {
  const NOW = new Date('2026-12-30T06:00:00Z');
  const candidate = (n: number, over = {}) =>
    ({
      id: randomUUID(),
      themeKey: `k${n}`,
      title: `Problem ${n}`,
      summary: 's',
      prd: {},
      claims: [],
      questions: [],
      state: 'candidate',
      reaction: null,
      reactedBy: null,
      card: { score: n, problem: 'p' },
      createdAt: new Date(),
      ...over,
    }) as any;
  const shelfWorld = (shelf: Record<string, jest.Mock> = {}) => {
    const w = world({ candidates: true, metrics: [METRIC], shelf });
    w.store.drafts.push(candidate(1), candidate(2), candidate(3));
    return w;
  };

  it('holds a session for each idea, side by side, with the metrics it may bet on', async () => {
    const w = shelfWorld();
    w.store.drafts.push(candidate(4));
    await w.service.tick(NOW);
    // One idea each, and no more sessions than may run at once.
    expect(w.posted.map((b) => b.candidates!.length)).toEqual([1, 1, 1]);
    expect(w.posted.map((b) => b.maxDrafts)).toEqual([1, 1, 1]);
    expect(w.store.insertRun.mock.calls.map(([row]) => row.sessions)).toEqual([
      3, 3, 3,
    ]);
    const body = w.posted[0];
    expect(body.mode).toBe('draft_candidates');
    expect(body.metrics).toEqual([
      expect.objectContaining({ id: METRIC.id, value: 40, direction: 'up' }),
    ]);
    expect(w.store.runs[0]).toMatchObject({
      inputRefs: { metrics: [{ id: METRIC.id }], directResult: true },
    });
    expect(body).toMatchObject({
      directResult: true,
      waitingPrds: [],
      questionLimits: { min: 0 },
    });
  });

  describe('the product manager’s run (01-01)', () => {
    const statements = [
      {
        id: 'c1',
        section: 'Challenge',
        sectionKey: 'challenge',
        status: 'decided',
        statement: 'People start and stop.',
        ownersOwnEdit: true,
      },
    ];
    const plan = {
      strategy: {
        challenge: 'People start and stop.',
        approach: 'Bring them back.',
        limits: ['No leaderboards.'],
      },
      learned: [{ what: 'They stop early.', suggest: 'Look there.' }],
    };
    const managed = () => {
      const w = world({ candidates: true, metrics: [METRIC] });
      (w.service as any).strategy.statements = jest.fn(async () => ({
        version: 1,
        statements,
      }));
      return w;
    };

    it('starts from the strategy and its goals, with what its last run learned', async () => {
      const w = managed();
      (w.store as any).lastPlan = async () => plan;
      (w.store as any).tried = async () => [
        {
          title: 'Know what to do next',
          state: 'dropped',
          measureId: METRIC.id,
          why: 'It is a bug.',
        },
      ];
      await w.service.runNow(OWNER);
      const body = w.posted[0];
      expect(body.mode).toBe('candidates');
      expect(body.manage).toEqual({
        statements: [
          {
            id: 'c1',
            section: 'Challenge',
            status: 'decided',
            says: 'People start and stop.',
            ownersOwnEdit: true,
          },
        ],
        room: MANAGE_ROOM,
        last: plan.strategy,
        learned: plan.learned,
        tried: [
          {
            title: 'Know what to do next',
            became: 'dropped',
            goal: METRIC.id,
            why: 'It is a bug.',
          },
        ],
      });
      expect(body.metrics).toEqual([
        expect.objectContaining({ id: METRIC.id }),
      ]);
      expect(body.strategy).toMatchObject(plan.strategy);
    });

    it('without a metric or a strategy it starts from the notes, as before', async () => {
      const bare = world({ candidates: true });
      await bare.service.runNow(OWNER);
      expect(bare.posted[0].manage).toBeUndefined();
      const w = managed();
      (w.service as any).strategy.statements = jest.fn(async () => ({
        version: 1,
        statements: [],
      }));
      await w.service.runNow(OWNER);
      expect(w.posted[0].manage).toBeUndefined();
    });

    it('keeps the plan and each opportunity, and hands it to the session that works it out', async () => {
      const w = managed();
      const run = (await w.service.runNow(OWNER))!;
      const given = (measureId: string, title: string) => ({
        themeKey: `goal-${title}`,
        title,
        problem: 'They finish and see nothing to do.',
        why: 'The largest step.',
        size: 'Forty people',
        evidence: '1 fact',
        labels: [],
        bucket: 'lane',
        laneId: null,
        score: 1,
        signals: [
          {
            ref: 's1',
            source: 'notes',
            sourceRef: `note:${w.personNote}`,
            noteId: w.personNote,
            quote: 'setup took forever',
          },
        ],
        opportunity: { measureId, cause: 'The page ends.', effect: 7 },
      });
      const out = await w.tool(GENERATOR_TOOLS.SUBMIT).run(
        {
          runId: run.id,
          spendUsd: 0.1,
          drafts: [],
          candidates: [
            given(METRIC.id, 'Know what to do next'),
            given('not-a-metric', 'Bring a colleague along'),
          ],
          report: { plan },
        },
        w.ctxOf(run.id, GENERATOR_TOOLS.SUBMIT),
      );
      expect(out.ok).toBe(true);
      expect((w.store.runs[0].report as any).plan).toEqual(plan);
      const cards = w.store.insertCandidates.mock.calls[0];
      const kept = (cards as unknown[]).flat().filter((c: any) => c?.title) as {
        opportunity?: unknown;
      }[];
      expect(kept[0].opportunity).toMatchObject({
        measureId: METRIC.id,
        cause: 'The page ends.',
        effect: '',
      });
      // It names no metric this run was given, so it is an ordinary candidate.
      expect(kept[1].opportunity).toBeUndefined();
    });

    it('a new plan replaces what the last one chose and nobody started on', async () => {
      const w = managed();
      const run = (await w.service.runNow(OWNER))!;
      const waits = (id: string, card: Record<string, unknown>) =>
        w.store.drafts.push({
          id,
          themeKey: id,
          state: 'candidate',
          reaction: null,
          card: { score: 9, ...card },
        } as any);
      waits('led', { opportunity: { measureId: METRIC.id } });
      waits('from-notes', {});
      const send = (candidates: unknown[], runId: string) =>
        w
          .tool(GENERATOR_TOOLS.SUBMIT)
          .run(
            { runId, spendUsd: 0, drafts: [], candidates, report: { plan } },
            w.ctxOf(runId, GENERATOR_TOOLS.SUBMIT),
          );
      const state = (id: string) =>
        w.store.drafts.find((d) => d.id === id)!.state;
      await send(
        [
          {
            themeKey: 'goal-next',
            title: 'Know what to do next',
            problem: 'They finish and see nothing to do.',
            why: 'The largest step.',
            size: 'Forty people',
            evidence: '1 fact',
            labels: [],
            bucket: 'lane',
            laneId: null,
            score: 1,
            signals: [
              {
                ref: 's1',
                source: 'notes',
                sourceRef: `note:${w.personNote}`,
                noteId: w.personNote,
                quote: 'setup took forever',
              },
            ],
            opportunity: { measureId: METRIC.id },
          },
        ],
        run.id,
      );
      expect(state('led')).toBe('lapsed');
      expect(state('from-notes')).toBe('candidate');
    });

    it('a session gets the review behind its idea, which counts as chosen', async () => {
      const w = shelfWorld();
      const opportunity = { measureId: METRIC.id, cause: 'The page ends.' };
      w.store.drafts[0].card = {
        ...(w.store.drafts[0].card as any),
        opportunity,
      };
      await w.service.tick(NOW);
      const sent = w.posted.flatMap((b) => b.candidates!);
      expect(sent.filter((c) => c.opportunity)).toEqual([
        expect.objectContaining({ opportunity, picked: true }),
      ]);
      expect(sent.filter((c) => !c.opportunity && c.picked)).toEqual([]);
    });
  });

  it('sends what waits already, and starts one from before again from its evidence', async () => {
    const w = shelfWorld();
    (w.store as any).waitingPrds = async () => [
      { id: 'w', title: 'A shorter setup', summary: 'Three steps.' },
    ];
    const old = { againAt: new Date(), prd: { problem: 'p' } };
    w.store.drafts.push(
      candidate(8, { ...old, onePage: rawPage() }),
      // On its own number, and from before the rules it was written under were kept.
      candidate(9, { ...old, onePage: directPage() }),
      candidate(10, {
        ...old,
        onePage: { ...directPage(), rules: ONE_PAGE_LIMITS.RULES },
      }),
    );
    await w.service.tick(NOW);
    expect(w.posted[0].waitingPrds).toEqual([
      { title: 'A shorter setup', summary: 'Three steps.' },
    ]);
    const sent = (n: number) =>
      w.posted
        .flatMap((b) => b.candidates!)
        .find((c) => c.title === `Problem ${n}`)!;
    expect(sent(8).draft).toBeUndefined();
    expect(sent(9).draft).toBeUndefined();
    expect(sent(10).draft).toBeDefined();
  });

  it("stops when enough wait, people's own included, and after a day's writing", async () => {
    for (const [open, shelf] of [
      [10, {}],
      [9, { peopleWaiting: jest.fn(async () => 1) }],
      [0, { writesSince: jest.fn(async () => SHELF.WRITES_PER_DAY) }],
    ] as [number, Record<string, jest.Mock>][]) {
      const w = shelfWorld(shelf);
      w.store.open = open;
      await w.service.tick(NOW);
      expect(w.posted).toHaveLength(0);
    }
  });

  it('starts no more sessions than there is room for, beside those going on', async () => {
    const asked = async (open: number, shelf = {}, going: string[] = []) => {
      const w = shelfWorld(shelf);
      w.store.drafts.push(...[4, 5, 6, 7].map((n) => candidate(n)));
      w.store.open = open;
      w.store.runs.push(
        ...going.map((trigger) => ({ trigger, status: 'running' }) as any),
      );
      await w.service.tick(NOW);
      return w.posted.length;
    };
    expect(await asked(0)).toBe(3);
    expect(await asked(8)).toBe(2);
    expect(await asked(10, { places: jest.fn(async () => 15) })).toBe(3);
    expect(
      await asked(0, {
        writesSince: jest.fn(async () => SHELF.WRITES_PER_DAY - 1),
      }),
    ).toBe(1);
    // Two sessions are going: one more, and only where a place is left for it.
    expect(await asked(0, {}, ['candidate', 'candidate'])).toBe(1);
    expect(await asked(8, {}, ['candidate', 'candidate'])).toBe(0);
    // A run that looks for problems goes alone.
    expect(await asked(0, {}, ['schedule'])).toBe(0);
  });

  it('one sent back carries its last version and what the owner said', async () => {
    const w = shelfWorld();
    w.store.drafts.push(
      candidate(0, {
        reaction: 'up',
        reactedBy: OWNER,
        againAt: new Date(),
        againComment: 'Make it smaller',
        prd: { problem: 'p' },
        onePage: rawPage(),
      }),
    );
    await w.service.tick(NOW);
    expect(
      w.posted
        .flatMap((b) => b.candidates!)
        .find((c) => c.title === 'Problem 0'),
    ).toMatchObject({
      again: true,
      ownerComment: 'Make it smaller',
      draft: { prd: { problem: 'p' }, onePage: { bet: { to: 55 } } },
    });
  });

  it('looks for more only when few problems are left, never against a daily number', async () => {
    const few = world({
      candidates: true,
      metrics: [METRIC],
      shelf: { backlog: jest.fn(async () => 2) },
    });
    await few.service.tick(NOW);
    expect(few.store.runs[0]).toMatchObject({ trigger: 'daily_min' });
    // Already looked today: never again to reach a number, however few are left.
    const looked = world({
      candidates: true,
      metrics: [METRIC],
      shelf: { backlog: jest.fn(async () => 0) },
    });
    jest
      .spyOn(looked.store, 'scheduledRunTaken')
      .mockImplementation(async () => true);
    await looked.service.tick(NOW);
    expect(looked.store.runs).toHaveLength(0);
    const enough = world({ candidates: true, metrics: [METRIC] });
    await enough.service.tick(NOW);
    expect(enough.store.runs).toHaveLength(0);
  });

  it('with no metric it is the old way: nothing is sent back and no metric is sent', async () => {
    const recheckOld = jest.fn(async () => 0);
    const w = world({ candidates: true, metrics: [], shelf: { recheckOld } });
    await w.service.tick(NOW);
    expect(recheckOld).not.toHaveBeenCalled();
    for (const b of w.posted) expect(b.metrics).toBeUndefined();
  });

  it('ally-ai down: the idea is free again at once; a refused request keeps its try', async () => {
    for (const [error, free] of [
      [new Error('down'), true],
      [Object.assign(new Error('422'), { refused: true }), false],
    ] as const) {
      const w = shelfWorld();
      w.ai.start.mockRejectedValueOnce(error);
      await w.service.tick(NOW);
      expect(w.store.runs[0]).toMatchObject({ stopReason: 'start_failed' });
      expect(w.store.drafts.some((d) => d.draftRunId)).toBe(!free);
    }
  });

  it('old proposals that cannot be sent back do not stop the tick', async () => {
    const w = shelfWorld({
      recheckOld: jest.fn(async () => {
        throw new Error('deadlock');
      }),
    });
    await w.service.tick(NOW);
    expect(w.posted).toHaveLength(3);
  });

  it('no badge for cards nobody can see', async () => {
    const w = shelfWorld();
    expect(await w.service.candidatesFor(OWNER)).toEqual([]);
    expect(await w.service.candidateCount(OWNER)).toBe(0);
    const old = world({ candidates: true, metrics: [] });
    old.store.drafts.push(candidate(1));
    expect(await old.service.candidateCount(OWNER)).toBe(1);
  });

  it('an approval covers what its reader saw', async () => {
    const w = shelfWorld();
    const d = candidate(9, {
      state: 'with_owner',
      onePage: rawPage(),
      miniPrd: { userStories: ['a'], existing: [], notIncluded: [] },
    });
    w.store.drafts.push(d);
    const { version } = await w.service.draft(OWNER, d.id);
    const o = {
      decisionId: 'x',
      generatedDraftId: d.id,
      decidedBy: OWNER,
      leaderUserId: OWNER,
      version,
    };
    d.title = 'Changed by someone';
    await expect(w.service.accept({} as never, o)).rejects.toThrow(
      /changed since/,
    );
    d.title = 'Problem 9';
    const again = await w.service.accept({} as never, o).catch((e) => e);
    expect(String(again)).not.toMatch(/changed since/);
  });

  it('the critic runs on a model from another company than the drafter', async () => {
    for (const [drafter, critic] of [
      ['gemini-3-flash-preview', 'gpt-5.4'],
      ['gpt-4.1', 'gemini-3-flash-preview'],
      // The writer's own default: the pair its marks were measured with (01-01).
      [GENERATOR_WRITER_MODEL, 'gpt-5.4'],
    ]) {
      const w = world({
        candidates: true,
        metrics: [METRIC],
        models: {
          pick: jest.fn(async () => ({ model: drafter, backup: null })),
        } as never,
      });
      w.store.drafts.push(candidate(1));
      await w.service.tick(NOW);
      const { roles, prices } = w.posted[0];
      expect(roles!.drafter.model).toBe(drafter);
      expect(roles!.critic.model).toBe(critic);
      expect(Object.keys(prices!)).toContain(critic);
    }
  });

  it('a stronger model writes, unless Settings picked one; the everyday one stands in', async () => {
    const pick = jest.fn(async (o: { codeDefault?: string }) => ({
      model: o.codeDefault ?? 'gemini-3-flash-preview',
      backup: null,
    }));
    const strong = world({
      candidates: true,
      metrics: [METRIC],
      models: { pick } as never,
    });
    strong.store.drafts.push(candidate(1));
    await strong.service.tick(NOW);
    const { roles, prices } = strong.posted[0];
    expect(roles!.drafter).toEqual({
      model: GENERATOR_WRITER_MODEL,
      backupModel: 'gemini-3-flash-preview',
    });
    expect(roles!.researcher.model).toBe(GENERATOR_DESK_MODEL);
    expect(roles!.critic.model).toBe('gpt-5.4');
    expect(Object.keys(prices!)).toContain(GENERATOR_WRITER_MODEL);
  });

  it('approving part keeps those parts, and writes the rest down as left out', async () => {
    const saveParts = jest.fn(async () => undefined);
    const w = shelfWorld({ saveParts });
    const d = candidate(9, {
      state: 'with_owner',
      miniPrd: { userStories: ['a', 'b'], existing: [], notIncluded: [] },
    });
    w.store.drafts.push(d);
    const o = { generatedDraftId: d.id, decidedBy: OWNER, leaderUserId: OWNER };
    await expect(
      w.service.accept({} as never, { ...o, keep: [] } as never),
    ).rejects.toThrow(/at least one/);
    expect(saveParts).not.toHaveBeenCalled();
    await w.service
      .accept({} as never, { ...o, keep: [1] } as never)
      .catch(() => undefined);
    expect(saveParts).toHaveBeenCalledWith({}, d.id, {
      userStories: ['b'],
      existing: [],
      notIncluded: ['a'],
    });
  });
});
