import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import {
  canSeeIdea,
  keepSeenCitations,
  oppCodeIn,
  rankSearch,
  readClassifier,
} from '../front-door/front-door.rules';
import {
  LIFECYCLE_ACTIVITY_KINDS,
  activityLine,
  lifecycleLine,
} from '../front-door/activity.rules';
import { LlmHubClassifier } from '../front-door/hub-classifier';
import { FRONT_DOOR_LIMITS } from '../front-door/front-door.constants';
import { readFileSync } from 'fs';
import { join } from 'path';
import { HUB_EVENT_KINDS, cleanPayload } from '../front-door/hub-events';
import { FrontDoorService, chatTitle } from '../front-door/front-door.service';
import { HubAgentTools } from '../front-door/hub-agent-tools.service';
import { NotesService } from '../notes/notes.service';
import { FakeNotesStore } from './notes.fake';
import type {
  ActivityRow,
  AgentActionRow,
  AgentRunRow,
  FrontDoorStorePort,
  SightIdeaRow,
} from '../front-door/front-door.store';
import type { IdeaState } from '../capture/capture.constants';

// ── Rules ──────────────────────────────────────────────────────────────────────

describe('front door rules', () => {
  const idea = (o: Partial<Parameters<typeof canSeeIdea>[1]> = {}) => ({
    ownerUserId: 1,
    state: 'not_started' as IdeaState,
    askerOnCard: false,
    ...o,
  });

  it('a private idea is seen by its author, the product owner and a card holder only; In interview is team-wide', () => {
    expect(canSeeIdea({ userId: 1, isProductOwner: false }, idea())).toBe(true);
    expect(canSeeIdea({ userId: 2, isProductOwner: false }, idea())).toBe(
      false,
    );
    expect(canSeeIdea({ userId: 2, isProductOwner: true }, idea())).toBe(true);
    expect(
      canSeeIdea(
        { userId: 2, isProductOwner: false },
        idea({ askerOnCard: true }),
      ),
    ).toBe(true);
    // Revamp R6 (owner, 12-11): an idea In interview is team-wide, like its draft PRD.
    expect(
      canSeeIdea(
        { userId: 2, isProductOwner: false },
        idea({ state: 'in_interview' }),
      ),
    ).toBe(true);
    for (const state of ['not_started', 'closed'] as IdeaState[]) {
      expect(
        canSeeIdea({ userId: 2, isProductOwner: false }, idea({ state })),
      ).toBe(false);
    }
    expect(
      canSeeIdea(
        { userId: 2, isProductOwner: false },
        idea({ state: 'opportunity' }),
      ),
    ).toBe(true);
  });

  it('reads the classifier: fixed labels, a confidence, the safe side below the bar', () => {
    expect(readClassifier('{"label":"idea","confidence":0.9}')).toEqual({
      label: 'idea',
      modelLabel: 'idea',
      confidence: 0.9,
    });
    expect(readClassifier('{"label":"request","confidence":0.4}').label).toBe(
      'question',
    );
    expect(readClassifier('{"label":"poem","confidence":0.99}').label).toBe(
      'question',
    );
    expect(readClassifier('{"label":"idea","confidence":7}').label).toBe(
      'question',
    );
    expect(readClassifier('not json').label).toBe('question');
    expect(readClassifier(null).label).toBe('question');
    // Chunk 10q, Gemini: a fenced reply, or words around the JSON, still reads.
    expect(
      readClassifier('```json\n{"label":"idea","confidence":0.92}\n```').label,
    ).toBe('idea');
  });

  // Chunk 10q: on 12-10 the owner's Skills Store idea was filed as a question. Gemini 3's thinking
  // used up the 60-token cap, the reply held no JSON, and code took the safe side.
  describe("the owner's Skills Store idea reads as an idea", () => {
    const OWNER_IDEA =
      'Its too complex to read skills from skill store. I need go to prompts and then search for the exact prompt, ask someone if this is the correct one and all. Would be great if we have views in each tabs for skills related to that component. For example all skills related to product hub are visible from product hub and the ones with access could edit those.';
    const template = readFileSync(
      join(__dirname, '../../prompts/product_hub/composer_intent.txt'),
      'utf8',
    );
    const classifierWith = (
      replies: { text: string; model: string; stopReason: string }[],
    ) => {
      const calls: { model: string; system: string; maxTokens: number }[] = [];
      const completion = {
        complete: async (req: {
          model: string;
          system: string;
          maxTokens: number;
        }) => {
          calls.push(req);
          return replies[calls.length - 1];
        },
      };
      const prompts = { getPromptByCode: async () => template };
      return {
        calls,
        classifier: new LlmHubClassifier(prompts as never, completion as never),
      };
    };

    it('gives Gemini room to think, and the prompt says a pain plus "would be great if" is an idea', async () => {
      const { calls, classifier } = classifierWith([
        {
          text: '{"label":"idea","confidence":0.93}',
          model: 'gemini-3-flash-preview',
          stopReason: 'stop',
        },
      ]);
      const out = await classifier.classify('composer_intent', OWNER_IDEA);
      expect(out).toMatchObject({ label: 'idea', modelLabel: 'idea' });
      expect(calls[0].system).toContain(OWNER_IDEA);
      expect(calls[0].system).toMatch(/would be great if/);
      expect(calls[0].maxTokens).toBe(FRONT_DOOR_LIMITS.CLASSIFY_MAX_TOKENS);
      expect(FRONT_DOOR_LIMITS.CLASSIFY_MAX_TOKENS).toBeGreaterThanOrEqual(
        1024,
      );
    });

    it('a reply cut short goes to the backup model, not to "question"', async () => {
      const { calls, classifier } = classifierWith([
        { text: '', model: 'gemini-3-flash-preview', stopReason: 'max_tokens' },
        {
          text: '```json\n{"label":"idea","confidence":0.9}\n```',
          model: 'gemini-2.5-flash',
          stopReason: 'stop',
        },
      ]);
      const out = await classifier.classify('composer_intent', OWNER_IDEA);
      expect(calls).toHaveLength(2);
      expect(out).toMatchObject({ label: 'idea', model: 'gemini-2.5-flash' });
    });
  });

  it('finds OPP codes however they are written', () => {
    expect(oppCodeIn('why is OPP-0142 stuck?')).toBe('OPP-0142');
    expect(oppCodeIn('opp 7')).toBe('OPP-0007');
    expect(oppCodeIn('opportunities')).toBeNull();
  });

  it('ranks an exact code first, then title words', () => {
    const r = rankSearch('funder reports OPP-0002', [
      {
        kind: 'idea',
        id: 'a',
        title: 'Funder reports by hand',
        text: '',
        code: null,
      },
      {
        kind: 'opportunity',
        id: 'OPP-0002',
        title: 'Quiz export',
        text: '',
        code: 'OPP-0002',
      },
      {
        kind: 'idea',
        id: 'c',
        title: 'Unrelated thing',
        text: 'nothing here',
        code: null,
      },
    ]);
    expect(r.map((x) => x.id)).toEqual(['OPP-0002', 'a']);
  });

  it('keeps only citations a tool returned in this run', () => {
    const seen = new Map([
      ['idea:1', { kind: 'idea' as const, id: '1', label: 'A', path: '/p/1' }],
    ]);
    expect(
      keepSeenCitations(['idea:1', 'idea:2', { ref: 'idea:1' }], seen),
    ).toEqual([{ kind: 'idea', id: '1', label: 'A', path: '/p/1' }]);
    expect(keepSeenCitations('idea:1', seen)).toEqual([]);
  });

  it('every inbox kind has a readable line, and payloads keep short labels only', () => {
    for (const k of HUB_EVENT_KINDS)
      expect(activityLine(k, {})).not.toBe('Something happened');
    for (const k of [...LIFECYCLE_ACTIVITY_KINDS, 'prd_version' as const])
      expect(lifecycleLine(k, {})).not.toBe('Something happened');
    expect(lifecycleLine('details_edited', { fields: ['title'] })).toBe(
      'Title changed',
    );
    expect(
      lifecycleLine('details_edited', { fields: ['plannedMonth', 'size'] }),
    ).toBe('Details edited: month and size');
    expect(lifecycleLine('stage_set', { to: 'building' })).toBe(
      'Stage set to Building',
    );
    expect(lifecycleLine('prd_version', { version: 2, author: 'person' })).toBe(
      'PRD version 2 saved after an edit',
    );
    expect(
      lifecycleLine('not_pursuing', { reason: 'secret words' }),
    ).not.toContain('secret');
    expect(cleanPayload({ a: 'x'.repeat(500), b: undefined, c: 3 })).toEqual({
      a: 'x'.repeat(80),
      c: 3,
    });
  });
});

// ── The service and the agent's tools, with planted private ideas ──────────────

const OWNER = 1; // writes a private idea
const OTHER = 2; // must never see it
const PO = 9; // the product owner
const HOLDER = 3; // holds a card on OWNER's idea

const IDEA_PRIVATE = '00000000-0000-4000-8000-000000000001';
const IDEA_OTHER_OWN = '00000000-0000-4000-8000-000000000002';
const IDEA_OPP = '00000000-0000-4000-8000-000000000003';
const IDEA_HELD = '00000000-0000-4000-8000-000000000004';

class World implements FrontDoorStorePort {
  ideas: (SightIdeaRow & { holders: number[] })[] = [];
  decisions: Record<string, unknown>[] = [];
  runs: AgentRunRow[] = [];
  acts: AgentActionRow[] = [];
  archived = new Set<string>();
  /** Idea id → the old Roadmap bug report it was copied from (chunk 10a imports of type 'bug'). */
  bugReports = new Map<string, string>();
  n = 0;

  constructor() {
    const base = (o: Partial<SightIdeaRow>) => ({
      title: '',
      words: '',
      state: 'not_started' as IdeaState,
      ownerUserId: OWNER,
      ownerName: 'Owner',
      area: null,
      typeName: null,
      oldRoadmapCode: null,
      opportunityCode: null,
      askerOnCard: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      holders: [] as number[],
      id: '',
      ...o,
    });
    this.ideas = [
      base({
        id: IDEA_PRIVATE,
        title: 'Funder reports retyped by hand',
        words: 'Trainers retype funder reports every month (secret plan)',
      }),
      base({
        id: IDEA_OTHER_OWN,
        title: 'Funder reports for my team',
        ownerUserId: OTHER,
        ownerName: 'Other',
      }),
      base({
        id: IDEA_OPP,
        title: 'Funder reports export',
        state: 'opportunity',
        opportunityCode: 'OPP-0142',
      }),
      {
        ...base({
          id: IDEA_HELD,
          title: 'Funder reports reminder',
          state: 'in_interview',
        }),
        holders: [HOLDER],
      },
    ];
  }

  async productOwnerUserId() {
    return PO;
  }
  async idea(id: string, asker: number) {
    const i = this.ideas.find((x) => x.id === id && !this.archived.has(x.id));
    return i ? { ...i, askerOnCard: i.holders.includes(asker) } : null;
  }
  async ideaByOldCode() {
    return null;
  }
  async opportunityIdea(code: string) {
    const i = this.ideas.find((x) => x.opportunityCode === code);
    return i ? { id: `opp-${i.id}`, ideaId: i.id } : null;
  }
  /** Deliberately leaky: returns every idea, so the code's own re-check is what's tested. */
  async searchCandidates() {
    return this.ideas.map((i) => ({
      kind: i.opportunityCode ? ('opportunity' as const) : ('idea' as const),
      id: i.opportunityCode ?? i.id,
      ideaId: i.id,
      title: i.title,
      text: i.words,
      code: i.opportunityCode ?? i.oldRoadmapCode,
      bugReportId: this.bugReports.get(i.id) ?? null,
    }));
  }
  inboxRows: ActivityRow[] = [];
  lifecycleRows: ActivityRow[] = [];
  async activity() {
    return this.inboxRows;
  }
  async lifecycleActivity() {
    return this.lifecycleRows;
  }
  ownQuestions: {
    id: string;
    ideaId: string;
    ideaTitle: string;
    text: string;
    since: Date;
  }[] = [];
  async ownIdeaQuestions() {
    return this.ownQuestions;
  }
  async classifyCallsSince() {
    return 0;
  }
  async insertDecision(row: Record<string, unknown>) {
    const id = `dec-${++this.n}`;
    this.decisions.push({ id, outcome: null, ...row });
    return id;
  }
  async decision(id: string) {
    return (this.decisions.find((d) => d.id === id) as never) ?? null;
  }
  async setOutcome(id: string, outcome: string, switchedTo: string | null) {
    const d = this.decisions.find((x) => x.id === id);
    if (!d || d.outcome) return false;
    Object.assign(d, { outcome, switchedTo });
    return true;
  }
  spent = 0;
  async spentSince() {
    return this.spent;
  }
  async reapStaleRuns() {}
  async insertRun(
    row: Omit<
      AgentRunRow,
      'id' | 'status' | 'costUsd' | 'answer' | 'toolCalls' | 'createdAt'
    >,
  ) {
    const id = `run-${++this.n}`;
    this.runs.push({
      id,
      status: 'running',
      costUsd: 0,
      answer: null,
      toolCalls: [],
      createdAt: new Date(),
      ...row,
    });
    return id;
  }
  async run(id: string) {
    return this.runs.find((r) => r.id === id) ?? null;
  }
  async runOfDecision(decisionId: string) {
    return this.runs.filter((r) => r.decisionId === decisionId).pop() ?? null;
  }
  async chatRuns(chatId: string) {
    return this.runs.filter((r) => r.id === chatId || r.chatId === chatId);
  }
  async questionChats(asker: number, limit: number) {
    return this.runs
      .filter(
        (r) =>
          r.askerUserId === asker && !r.chatId && !r.ideaId && r.decisionId,
      )
      .map((r) => ({
        id: r.id,
        words: r.words,
        activityAt: this.runs
          .filter((f) => f.id === r.id || f.chatId === r.id)
          .reduce((a, f) => (f.createdAt > a ? f.createdAt : a), r.createdAt),
      }))
      .sort((a, b) => +b.activityAt - +a.activityAt)
      .slice(0, limit);
  }
  async linkChatIdea(chatId: string, ideaId: string) {
    const r = this.runs.find((x) => x.id === chatId && !x.chatId);
    if (r && !r.ideaId) r.ideaId = ideaId;
  }
  async finishRun(id: string, patch: { status: AgentRunRow['status'] }) {
    const r = this.runs.find((x) => x.id === id)!;
    if (r.status === 'running') Object.assign(r, patch);
  }
  async appendToolCall(runId: string, call: Record<string, unknown>) {
    this.runs.find((r) => r.id === runId)!.toolCalls.push(call);
  }
  async insertAction(
    row: Omit<AgentActionRow, 'id' | 'undoneAt' | 'createdAt'>,
  ) {
    const id = `act-${++this.n}`;
    this.acts.push({ id, undoneAt: null, createdAt: new Date(), ...row });
    return id;
  }
  async actions(runId: string) {
    return this.acts.filter((a) => a.runId === runId);
  }
  async action(id: string) {
    return this.acts.find((a) => a.id === id) ?? null;
  }
  async markUndone(id: string) {
    const a = this.acts.find((x) => x.id === id);
    if (!a || a.undoneAt || !a.undoable) return false;
    a.undoneAt = new Date();
    return true;
  }
  async archiveCapture(id: string, owner: number) {
    const i = this.ideas.find((x) => x.id === id);
    if (!i || i.ownerUserId !== owner || i.state !== 'not_started')
      return false;
    this.archived.add(id);
    return true;
  }
}

function setup(
  opts: {
    label?: string;
    confidence?: number;
    toggle?: (u: number) => boolean;
    /** Chunk 10l: the Hub setting `composerReportsBugs` (off unless set). */
    bugsOn?: boolean;
    /** hub-qa 12-11: the Manual/Analytics tools each asker may use (unset: no access service). */
    sources?: (u: number) => string[];
    /** 12-18: what the decision model answers for Home's one box (unset: no answer). */
    kinds?: Record<string, number>;
  } = {},
) {
  const world = new World();
  const bugs = {
    on: jest.fn(async () => !!opts.bugsOn),
    file: jest.fn(async () => ({
      id: 'report-1',
      code: 'OPP-1004',
      queued: true,
    })),
  };
  const holders = new Set([OWNER, OTHER, PO, HOLDER]);
  const notesStore = new FakeNotesStore();
  const toggles = {
    hasToggle: jest.fn(async (u: number) =>
      (opts.toggle ?? ((x) => holders.has(x)))(u),
    ),
  };
  const classifier = {
    classify: jest.fn(async () => ({
      label: (opts.label ?? 'idea') as never,
      modelLabel: (opts.label ?? 'idea') as never,
      confidence: opts.confidence ?? 0.9,
      model: 'gpt-4o-mini',
      error: null,
    })),
  };
  const kindReader = {
    read: jest.fn(async () =>
      opts.kinds
        ? {
            probabilities: opts.kinds,
            model: 'typesafe/jev-1.14.0',
            error: null,
          }
        : { probabilities: {}, model: null, error: 'OpenRouter answered 503' },
    ),
  };
  const captures = {
    capture: jest.fn(async (u: number, i: { words: string }) => ({
      idea: { id: 'new-idea', words: i.words },
    })),
    close: jest.fn(async (u: number, id: string) => {
      const i = world.ideas.find((x) => x.id === id);
      if (!i || i.ownerUserId !== u) throw new NotFoundException();
      if (i.state !== 'not_started' && i.state !== 'in_interview')
        throw new BadRequestException('Only an idea without an Opportunity');
      i.state = 'closed';
    }),
    reopen: jest.fn(async (u: number, id: string) => {
      const i = world.ideas.find((x) => x.id === id)!;
      i.state = 'not_started';
    }),
    link: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
    startInterview: jest.fn(async (u: number, id: string) => {
      const i = world.ideas.find((x) => x.id === id);
      if (!i || i.ownerUserId !== u) throw new NotFoundException();
    }),
    keepAsNote: jest.fn(async (u: number, id: string) => {
      const i = world.ideas.find((x) => x.id === id);
      if (i && i.ownerUserId === u && i.state === 'in_interview')
        i.state = 'not_started';
    }),
  };
  const needsYou = {
    list: jest.fn(async () => ({
      items: [] as unknown[],
      betDecisions: [] as unknown[],
      leaderDecisions: [] as unknown[],
      updates: [] as unknown[],
      unread: 0,
    })),
    people: jest.fn(async () => ({ people: [] })),
    pass: jest.fn(async (u: number) => {
      if (u !== OWNER)
        throw new ForbiddenException('Only the owner or holder can pass this');
    }),
  };
  const sourceAccess = opts.sources
    ? {
        allowed: jest.fn(async (u: number) => opts.sources!(u)),
        may: jest.fn(async (u: number, t: string) =>
          opts.sources!(u).includes(t),
        ),
      }
    : undefined;
  const research = {
    run: jest.fn(async (name: string) => ({
      ok: true,
      class: name.startsWith('manual') ? 'manual' : 'analytics',
      items: [{ title: 'Ideas and Opportunities', text: 'How an idea locks.' }],
    })),
  };
  // eslint-disable-next-line prefer-const -- assigned below, after the service it needs
  let tools!: HubAgentTools;
  // The fake ally-ai: replays a script of tool calls through the real tools, then answers.
  let script: { tool: string; input: Record<string, unknown> }[] = [];
  let answerRefs: string[] = [];
  const outcomes: Record<string, unknown>[] = [];
  const ai = {
    run: jest.fn(async (body: { run_id: string }) => {
      for (const step of script) {
        const tool = tools.tools().find((t) => t.name === step.tool)!;
        try {
          outcomes.push(
            await tool.run(step.input, {
              agent: 'product_hub_agent',
              runId: body.run_id,
              tool: step.tool,
            }),
          );
        } catch (e) {
          outcomes.push({ refused: (e as AgentGatewayRefusal).reason });
        }
      }
      return {
        status: 'finished' as const,
        answer: { text: 'Here is what I found.', refs: answerRefs },
        steps: [],
        estimated_cost_usd: 0.003,
      };
    }),
  };
  const service = new FrontDoorService(
    world,
    classifier,
    ai,
    captures as never,
    toggles as never,
    { gatewayUrl: () => 'http://gw', sign: jest.fn(() => 'tok') } as never,
    { getPromptByCode: async () => 'You are the Hub agent.' } as never,
    {
      resolve: async () => ({ model: 'gpt-4o-mini', tierModel: 'gpt-4o-mini' }),
    } as never,
    bugs,
    sourceAccess as never,
    new NotesService(notesStore, toggles as never),
    undefined,
    kindReader,
  );
  tools = new HubAgentTools(
    { register: jest.fn() } as never,
    world,
    service,
    captures as never,
    {
      view: jest.fn(async () => ({ pieces: [] })),
      pinIfReady: jest.fn(),
    } as never,
    { startIfReady: jest.fn() } as never,
    needsYou as never,
    {
      detail: jest.fn(async (_u: number, code: string) => ({
        code,
        title: 'Funder reports export',
        status: 'needs_leader',
        case: 'The case.',
        leader: { current: null, decider: { name: 'Owner' } },
        documents: [
          {
            pieceKey: 'opportunity_case',
            name: 'Opportunity case',
            state: 'locked',
            met: 7,
            total: 7,
          },
        ],
      })),
    } as never,
    toggles as never,
    sourceAccess as never,
    research as never,
  );
  return {
    world,
    notesStore,
    research,
    sourceAccess,
    bugs,
    service,
    tools,
    classifier,
    kindReader,
    captures,
    needsYou,
    ai,
    outcomes,
    script: (s: typeof script, refs: string[] = []) => {
      script = s;
      answerRefs = refs;
    },
  };
}

describe('the composer', () => {
  it('an idea is captured as before, and the decision is logged with a hash, not the words', async () => {
    const t = setup({ label: 'idea' });
    const out = await t.service.composer(OWNER, {
      words: 'Trainers retype quiz scores',
    });
    expect(out.reading).toBe('idea');
    expect(t.captures.capture).toHaveBeenCalledWith(OWNER, {
      words: 'Trainers retype quiz scores',
      source: undefined,
    });
    expect(t.world.decisions[0]).toMatchObject({
      kind: 'composer_intent',
      label: 'idea',
      confidence: 0.9,
      model: 'gpt-4o-mini',
    });
    expect(JSON.stringify(t.world.decisions[0])).not.toContain('quiz');
  });

  it('a question is answered by the agent, with only citations it read', async () => {
    const t = setup({ label: 'question' });
    t.script(
      [{ tool: 'hub_search', input: { query: 'funder reports' } }],
      ['opportunity:OPP-0142', 'idea:made-up'],
    );
    const out = (await t.service.composer(OTHER, {
      words: 'Do we already have something for funder reports?',
    })) as {
      answer: { citations: { id: string; path: string }[] };
    };
    expect(out.answer.citations).toEqual([
      expect.objectContaining({
        id: 'OPP-0142',
        path: '/product-hub/roadmap/OPP-0142',
      }),
    ]);
  });

  it('switching "This was a question" archives the capture and answers; "Save as an idea" captures', async () => {
    const t = setup({ label: 'idea' });
    const first = await t.service.composer(OWNER, {
      words: 'what is waiting on me',
    });
    t.world.ideas.push({
      ...t.world.ideas[0],
      id: '00000000-0000-4000-8000-0000000000aa',
      holders: [],
    });
    const switched = await t.service.switchReading(OWNER, first.decisionId, {
      to: 'question',
      words: 'what is waiting on me',
      ideaId: '00000000-0000-4000-8000-0000000000aa',
    });
    expect(switched.reading).toBe('question');
    expect(t.world.archived.has('00000000-0000-4000-8000-0000000000aa')).toBe(
      true,
    );
    expect(t.world.decisions[0]).toMatchObject({
      outcome: 'switch',
      switchedTo: 'question',
    });
    await expect(
      t.service.switchReading(OWNER, first.decisionId, {
        to: 'idea',
        words: 'what is waiting on me',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('"This was a question" puts back the interview Home already started, then archives', async () => {
    const t = setup({ label: 'idea' });
    const first = await t.service.composer(OWNER, {
      words: 'what is waiting on me',
    });
    const started = {
      ...t.world.ideas[0],
      id: '00000000-0000-4000-8000-0000000000bb',
      words: 'what is waiting on me',
      state: 'in_interview' as const,
      holders: [] as number[],
    };
    // Another of my ideas in interview, with other words: never touched.
    const other = {
      ...started,
      id: '00000000-0000-4000-8000-0000000000cc',
      words: 'something else entirely',
    };
    t.world.ideas.push(started, other);
    await t.service.switchReading(OWNER, first.decisionId, {
      to: 'question',
      words: 'what is waiting on me',
      ideaId: started.id,
    });
    expect(t.captures.keepAsNote).toHaveBeenCalledWith(OWNER, started.id);
    expect(t.world.archived.has(started.id)).toBe(true);

    const second = await t.service.composer(OWNER, {
      words: 'what is waiting on me',
    });
    await t.service.switchReading(OWNER, second.decisionId, {
      to: 'question',
      words: 'what is waiting on me',
      ideaId: other.id,
    });
    expect(other.state).toBe('in_interview');
    expect(t.world.archived.has(other.id)).toBe(false);
  });

  it("can't switch someone else's reading, or a different message", async () => {
    const t = setup({ label: 'question' });
    const first = await t.service.composer(OWNER, { words: 'hello there' });
    await expect(
      t.service.switchReading(OTHER, first.decisionId, {
        to: 'idea',
        words: 'hello there',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      t.service.switchReading(OWNER, first.decisionId, {
        to: 'idea',
        words: 'other words',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a request is carried out as the asker, and Undo reverses it', async () => {
    const t = setup({ label: 'request' });
    t.script([{ tool: 'hub_close_idea', input: { ideaId: IDEA_PRIVATE } }]);
    const out = (await t.service.composer(OWNER, {
      words: 'close my funder reports idea',
    })) as {
      request: {
        actions: { id: string; undoable: boolean; summary: string }[];
      };
    };
    expect(out.request.actions).toEqual([
      expect.objectContaining({
        undoable: true,
        summary: 'Closed "Funder reports retyped by hand".',
      }),
    ]);
    expect(t.world.ideas[0].state).toBe('closed');
    await t.service.undoAction(OWNER, out.request.actions[0].id);
    expect(t.world.ideas[0].state).toBe('not_started');
    expect(t.world.decisions[0]).toMatchObject({ outcome: 'undo' });
    await expect(
      t.service.undoAction(OTHER, out.request.actions[0].id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stops at the spending cap and says so', async () => {
    const t = setup({ label: 'question' });
    t.world.spent = 100;
    const out = (await t.service.composer(OWNER, {
      words: 'why is OPP-0142 stuck?',
    })) as { answer: { status: string } };
    expect(out.answer.status).toBe('capped');
    expect(t.ai.run).not.toHaveBeenCalled();
  });

  it('refuses everyone without PRODUCT_HUB: composer, search, activity, undo, switch', async () => {
    const t = setup({ toggle: () => false });
    await expect(
      t.service.composer(OTHER, { words: 'x y' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(t.service.search(OTHER, 'funder')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      t.service.ideaActivity(OTHER, IDEA_OPP),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(t.service.undoAction(OTHER, 'act-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      t.service.switchReading(OTHER, 'dec-1', { to: 'idea', words: 'x' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.classifier.classify).not.toHaveBeenCalled();
  });
});

// 12-15 (owner): a question asked on Home is a chat of its own in Recent chats; asking again in
// it carries the chat on; an idea said in it, or "Save as an idea", makes the chat that idea.
describe('question chats', () => {
  const ask = async (
    t: ReturnType<typeof setup>,
    words: string,
    chatId?: string,
    user = OWNER,
  ) =>
    (await t.service.composer(user, { words, chatId })) as {
      decisionId: string;
      reading: string;
      answer?: { runId: string; chatId: string };
      capture?: { idea: { id: string } };
    };

  it('a question starts a chat; asking again in it carries it on, with the chat so far', async () => {
    const t = setup({ label: 'question' });
    const first = await ask(t, 'Who leads OPP-0142?');
    expect(first.answer!.chatId).toBe(first.answer!.runId);
    const second = await ask(t, 'And since when?', first.answer!.chatId);
    expect(second.answer!.chatId).toBe(first.answer!.chatId);
    expect(second.answer!.runId).not.toBe(first.answer!.runId);
    // The agent reads the chat so far; the run keeps only the new words.
    const sent = t.ai.run.mock.calls[1][0] as unknown as { words: string };
    expect(sent.words).toContain('Asked: Who leads OPP-0142?');
    expect(sent.words).toContain('The Hub answered: Here is what I found.');
    expect(sent.words).toMatch(/Now asked: And since when\?$/);
    expect(t.world.runs[1].words).toBe('And since when?');

    const list = await t.service.questionChats(OWNER);
    expect(list).toEqual([
      expect.objectContaining({
        id: first.answer!.chatId,
        title: 'Who leads OPP-0142?',
      }),
    ]);
    const chat = await t.service.questionChat(OWNER, first.answer!.chatId);
    expect(chat.ideaId).toBeNull();
    expect(chat.turns.map((x) => [x.words, x.text])).toEqual([
      ['Who leads OPP-0142?', 'Here is what I found.'],
      ['And since when?', 'Here is what I found.'],
    ]);
  });

  it('an idea said in the chat makes the chat that idea, and it leaves the question list', async () => {
    const t = setup({ label: 'question' });
    const first = await ask(t, 'Can trainers export scores?');
    t.classifier.classify.mockResolvedValueOnce({
      label: 'idea' as never,
      modelLabel: 'idea' as never,
      confidence: 0.9,
      model: 'gpt-4o-mini',
      error: null,
    });
    const idea = await ask(
      t,
      'Then trainers should get a one-click export',
      first.answer!.chatId,
    );
    expect(idea.capture!.idea.id).toBe('new-idea');
    expect(await t.service.questionChats(OWNER)).toEqual([]);
    expect(
      (await t.service.questionChat(OWNER, first.answer!.chatId)).ideaId,
    ).toBe('new-idea');
    // A message sent to a chat that is an idea now starts a new chat.
    const later = await ask(t, 'What else?', first.answer!.chatId);
    expect(later.answer!.chatId).toBe(later.answer!.runId);
  });

  it('"Save as an idea" on an answer makes its chat that idea', async () => {
    const t = setup({ label: 'question' });
    const first = await ask(t, 'export quiz scores for funders');
    await t.service.switchReading(OWNER, first.decisionId, {
      to: 'idea',
      words: 'export quiz scores for funders',
    });
    expect(await t.service.questionChats(OWNER)).toEqual([]);
  });

  it("someone else's chat is not found, and is not carried on", async () => {
    const t = setup({ label: 'question' });
    const first = await ask(t, 'Who leads OPP-0142?');
    await expect(
      t.service.questionChat(OTHER, first.answer!.chatId),
    ).rejects.toBeInstanceOf(NotFoundException);
    const theirs = await ask(t, 'And since when?', first.answer!.chatId, OTHER);
    expect(theirs.answer!.chatId).toBe(theirs.answer!.runId);
    expect(await t.service.questionChats(OTHER)).toHaveLength(1);
    expect(await t.service.questionChats(OWNER)).toHaveLength(1);
  });

  it('titles a long first message on one line, cut at a word', () => {
    expect(chatTitle('Who\nleads   it?')).toBe('Who leads it?');
    const long = chatTitle('word '.repeat(40));
    expect(long.length).toBeLessThanOrEqual(81);
    expect(long.endsWith('word…')).toBe(true);
  });
});

describe('planted private ideas never leak', () => {
  const titles = (r: { results: { title: string }[] }) =>
    r.results.map((x) => x.title).sort();

  it('search shows another person only what they may see, even when the SQL candidates leak', async () => {
    const t = setup();
    // The reminder is In interview: team-wide since revamp R6.
    expect(titles(await t.service.search(OTHER, 'funder reports'))).toEqual([
      'Funder reports export',
      'Funder reports for my team',
      'Funder reports reminder',
    ]);
    expect(titles(await t.service.search(HOLDER, 'funder reports'))).toEqual([
      'Funder reports export',
      'Funder reports reminder',
    ]);
    expect(titles(await t.service.search(PO, 'funder reports'))).toHaveLength(
      4,
    );
    expect(
      titles(await t.service.search(OWNER, 'funder reports')),
    ).toHaveLength(3);
  });

  it('search marks an old Roadmap bug report with its report id, and leaves ideas alone', async () => {
    const t = setup();
    const BUG_IDEA = '00000000-0000-4000-8000-0000000000b9';
    const REPORT = '00000000-0000-4000-8000-0000000000aa';
    t.world.ideas.push({
      ...t.world.ideas[2],
      id: BUG_IDEA,
      title: 'An app user’s report (OPP-0993)',
      words: 'An app user’s report from the old Roadmap.',
      state: 'not_started',
      opportunityCode: null,
      oldRoadmapCode: 'OPP-0993',
    });
    t.world.bugReports.set(BUG_IDEA, REPORT);
    const { results } = (await t.service.search(OWNER, 'OPP-0993')) as {
      results: { ideaId: string; bugReportId: string | null }[];
    };
    expect(results.find((r) => r.ideaId === BUG_IDEA)?.bugReportId).toBe(
      REPORT,
    );
    const ideas = (await t.service.search(OWNER, 'funder reports')) as {
      results: { ideaId: string; bugReportId: string | null }[];
    };
    const others = ideas.results.filter((r) => r.ideaId !== BUG_IDEA);
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((r) => r.bugReportId === null)).toBe(true);
  });

  it("an answer run can't read, cite or act on another person's private idea", async () => {
    const t = setup({ label: 'question' });
    t.script(
      [
        { tool: 'hub_search', input: { query: 'funder reports secret plan' } },
        { tool: 'hub_read_idea', input: { ideaId: IDEA_PRIVATE } },
        { tool: 'hub_read_activity', input: { ideaId: IDEA_PRIVATE } },
        { tool: 'hub_read_opportunity', input: { code: 'OPP-0142' } },
      ],
      [`idea:${IDEA_PRIVATE}`, 'opportunity:OPP-0142'],
    );
    const out = (await t.service.composer(OTHER, {
      words: 'what is the secret plan?',
    })) as {
      answer: { citations: { id: string }[] };
    };
    expect(t.outcomes[1]).toEqual({ refused: 'not_found' });
    expect(t.outcomes[2]).toEqual({ refused: 'not_found' });
    expect(JSON.stringify(t.outcomes)).not.toContain('secret plan');
    expect(JSON.stringify(t.outcomes)).not.toContain('retyped by hand');
    expect(out.answer.citations.map((c) => c.id)).toEqual(['OPP-0142']);
  });

  it("an Opportunity's activity merges its lifecycle events and PRD versions, newest first", async () => {
    const t = setup();
    const row = (
      id: string,
      kind: ActivityRow['kind'],
      at: string,
      payload: Record<string, unknown> = {},
      actorKind: ActivityRow['actorKind'] = 'person',
    ): ActivityRow => ({
      id,
      kind,
      actorKind,
      actorUserId: actorKind === 'person' ? OWNER : null,
      actorName: actorKind === 'person' ? 'Owner' : null,
      ideaId: IDEA_OPP,
      opportunityId: `opp-${IDEA_OPP}`,
      payload,
      createdAt: new Date(at),
    });
    t.world.inboxRows = [
      row('a', 'leader_chosen', '2026-12-10T10:00:00Z'),
      row('b', 'opportunity_generated', '2026-12-09T10:00:00Z', {
        code: 'OPP-0142',
      }),
    ];
    t.world.lifecycleRows = [
      row('c', 'stage_set', '2026-12-10T12:00:00Z', { to: 'building' }),
      row('d', 'details_edited', '2026-12-10T11:00:00Z', {
        fields: ['goal'],
      }),
      row(
        'e',
        'prd_version',
        '2026-12-09T12:00:00Z',
        { version: 1, author: 'hub', label: 'all sections locked' },
        'agent',
      ),
      row('f', 'leader_removed', '2026-12-10T13:00:00Z'),
    ];
    const out = await t.service.opportunityActivity(PO, 'OPP-0142');
    expect(out.items.map((i) => i.text)).toEqual([
      'Leader removed',
      'Stage set to Building',
      'Details edited: goal',
      'Leader chosen',
      'PRD version 1 written (all sections locked)',
      'Became an Opportunity: OPP-0142',
    ]);
  });

  it('activity on a private idea is not found for anyone else', async () => {
    const t = setup();
    await expect(
      t.service.ideaActivity(OTHER, IDEA_PRIVATE),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.ideaActivity(PO, IDEA_PRIVATE)).resolves.toEqual({
      items: [],
    });
  });
});

describe('requests are refused when the asker lacks the permission', () => {
  const cases: [
    string,
    number,
    { tool: string; input: Record<string, unknown> },
  ][] = [
    [
      "close someone else's private idea",
      OTHER,
      { tool: 'hub_close_idea', input: { ideaId: IDEA_PRIVATE } },
    ],
    [
      "close someone else's visible Opportunity",
      OTHER,
      { tool: 'hub_close_idea', input: { ideaId: IDEA_OPP } },
    ],
    [
      'close an idea in interview they only hold a card on',
      HOLDER,
      { tool: 'hub_close_idea', input: { ideaId: IDEA_HELD } },
    ],
    [
      "start the interview on someone else's idea",
      OTHER,
      { tool: 'hub_start_interview', input: { ideaId: IDEA_PRIVATE } },
    ],
    [
      'link to a private idea they cannot see',
      OTHER,
      {
        tool: 'hub_link_ideas',
        input: { ideaId: IDEA_OTHER_OWN, linkedId: IDEA_PRIVATE },
      },
    ],
    [
      "pass a card they don't hold",
      OTHER,
      {
        tool: 'hub_pass_question',
        input: { questionId: IDEA_HELD, toUserId: PO },
      },
    ],
    [
      'act on a made-up id',
      OWNER,
      { tool: 'hub_close_idea', input: { ideaId: 'not-a-uuid' } },
    ],
  ];

  it.each(cases)('%s', async (_name, asker, step) => {
    const t = setup({ label: 'request' });
    t.script([step]);
    const out = (await t.service.composer(asker, {
      words: 'please do it',
    })) as { request: { actions: unknown[] } };
    expect(t.outcomes[0]).toHaveProperty('refused');
    expect(out.request.actions).toEqual([]);
    expect(t.world.acts).toEqual([]);
  });

  it('an answer run has no action in its token (only a request run does)', async () => {
    const t = setup({ label: 'question' });
    await t.service.composer(OWNER, { words: 'close it' });
    const body = t.ai.run.mock.calls[0][0] as unknown as {
      tools: { name: string }[];
    };
    expect(body.tools.map((x) => x.name)).not.toContain('hub_close_idea');
  });
});

// ── Chunk 10l: "something's broken" from Home ─────────────────────────────────

describe('the composer: a bug from Home (chunk 10l)', () => {
  const words =
    'Certificates still show the old course name after I renamed it';
  const context = {
    screen: '/product-hub',
    device: 'Chrome 131',
    os: 'macOS',
    clientTimestamp: '2026-12-09T08:50:00.000Z',
  };

  it('is off by default: the classifier is offered the three labels, and nothing is filed', async () => {
    const t = setup({ label: 'idea' });
    await t.service.composer(OWNER, { words, context });
    expect(t.classifier.classify).toHaveBeenCalledWith(
      'composer_intent',
      words,
      { labels: ['idea', 'question', 'request'] },
    );
    expect(t.bugs.file).not.toHaveBeenCalled();
    expect(t.captures.capture).toHaveBeenCalled();
  });

  it('with the setting off, a "broken" answer files nothing and creates no idea', async () => {
    const t = setup({ label: 'broken' });
    const out = await t.service.composer(OWNER, { words, context });
    expect(t.bugs.file).not.toHaveBeenCalled();
    expect(t.captures.capture).not.toHaveBeenCalled();
    expect(out).not.toHaveProperty('bug');
  });

  it('with the setting on, files through the bug-reports service with the context, and never captures an idea', async () => {
    const t = setup({ label: 'broken', bugsOn: true });
    const out = await t.service.composer(
      OWNER,
      { words, context },
      new Date(),
      'tenant-1',
    );
    expect(t.classifier.classify).toHaveBeenCalledWith(
      'composer_intent',
      words,
      { labels: ['idea', 'question', 'request', 'broken'] },
    );
    expect(t.bugs.file).toHaveBeenCalledWith({
      userId: OWNER,
      tenantId: 'tenant-1',
      words,
      context,
    });
    expect(t.captures.capture).not.toHaveBeenCalled();
    expect(t.ai.run).not.toHaveBeenCalled();
    expect(out).toMatchObject({
      reading: 'broken',
      bug: {
        id: 'report-1',
        code: 'OPP-1004',
        queued: true,
        path: '/product-hub/bugs/report/report-1',
      },
    });
    expect(t.world.decisions[0]).toMatchObject({ label: 'broken' });
  });

  it('a failed read of the setting is off (the safe side)', async () => {
    const t = setup({ label: 'broken', bugsOn: true });
    t.bugs.on.mockRejectedValueOnce(new Error('db down'));
    await t.service.composer(OWNER, { words });
    expect(t.bugs.file).not.toHaveBeenCalled();
  });

  it('without PRODUCT_HUB it is refused, and nothing is filed', async () => {
    const t = setup({ label: 'broken', bugsOn: true, toggle: () => false });
    await expect(
      t.service.composer(OWNER, { words, context }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.bugs.file).not.toHaveBeenCalled();
    expect(t.classifier.classify).not.toHaveBeenCalled();
  });

  it('"It\'s an idea, not a bug": the report stays, and the words are kept as a note (Not started, no interview)', async () => {
    const t = setup({ label: 'broken', bugsOn: true });
    const out = await t.service.composer(OWNER, { words, context });
    const switched = await t.service.switchReading(OWNER, out.decisionId, {
      to: 'idea',
      words,
    });
    expect(switched).toMatchObject({
      reading: 'idea',
      fromBug: { reportKept: true },
      capture: { idea: { id: 'new-idea' } },
    });
    expect(t.captures.capture).toHaveBeenCalledTimes(1);
    expect(t.captures.startInterview).not.toHaveBeenCalled();
    // No withdraw: the bug-reports service was called once, to file, and nothing else.
    expect(t.bugs.file).toHaveBeenCalledTimes(1);
    expect(t.world.decisions[0]).toMatchObject({
      outcome: 'switch',
      switchedTo: 'idea',
    });
  });

  it('a bug can only be switched to an idea, and only once', async () => {
    const t = setup({ label: 'broken', bugsOn: true });
    const out = await t.service.composer(OWNER, { words });
    await expect(
      t.service.switchReading(OWNER, out.decisionId, { to: 'question', words }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      t.service.switchReading(OWNER, out.decisionId, { to: 'broken', words }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await t.service.switchReading(OWNER, out.decisionId, { to: 'idea', words });
    await expect(
      t.service.switchReading(OWNER, out.decisionId, { to: 'idea', words }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('Undo logs the undo and keeps the report; refused for other readings and other people', async () => {
    const t = setup({ label: 'broken', bugsOn: true });
    const out = await t.service.composer(OWNER, { words });
    await expect(
      t.service.undoBugReading(OTHER, out.decisionId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await t.service.undoBugReading(OWNER, out.decisionId)).toEqual({
      decisionId: out.decisionId,
      reportKept: true,
    });
    expect(t.world.decisions[0]).toMatchObject({ outcome: 'undo' });
    await expect(
      t.service.undoBugReading(OWNER, out.decisionId),
    ).rejects.toBeInstanceOf(BadRequestException);

    const idea = setup({ label: 'idea', bugsOn: true });
    const captured = await idea.service.composer(OWNER, { words: 'Dark mode' });
    await expect(
      idea.service.undoBugReading(OWNER, captured.decisionId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reads "broken" only when it was offered', () => {
    expect(readClassifier('{"label":"broken","confidence":0.9}').label).toBe(
      'question',
    );
    expect(
      readClassifier('{"label":"broken","confidence":0.9}', [
        'idea',
        'question',
        'request',
        'broken',
      ]).label,
    ).toBe('broken');
  });
});

// ── hub-qa 12-11: the Manual, Analytics, and "what's waiting on me" ─────────────

describe('the Hub agent reads the Manual and Analytics only as the asker may', () => {
  const tokenTools = (t: ReturnType<typeof setup>) =>
    (
      t.ai.run.mock.calls[0][0] as unknown as { tools: { name: string }[] }
    ).tools.map((x) => x.name);

  it('without the access service (an older wiring) no source tool reaches the token', async () => {
    const t = setup({ label: 'question' });
    await t.service.composer(OWNER, { words: 'How does an idea lock?' });
    expect(tokenTools(t)).not.toContain('manual_search');
    expect(tokenTools(t)).not.toContain('analytics_usage');
  });

  it('a Manual reader gets the Manual tools, with their shared definitions; analytics stays out', async () => {
    const t = setup({
      label: 'question',
      sources: (u) => (u === OWNER ? ['manual_search', 'manual_read'] : []),
    });
    t.script([{ tool: 'manual_search', input: { query: 'Opportunity' } }]);
    await t.service.composer(OWNER, {
      words:
        'How does the Product Hub decide an idea is ready to become an Opportunity?',
    });
    expect(tokenTools(t)).toEqual(
      expect.arrayContaining(['manual_search', 'manual_read']),
    );
    expect(tokenTools(t)).not.toContain('analytics_ai_spend');
    expect(t.research.run).toHaveBeenCalledWith(
      'manual_search',
      { query: 'Opportunity' },
      expect.any(String),
    );
    expect(t.outcomes[0]).toMatchObject({ ok: true, class: 'manual' });
  });

  it('a call outside the asker’s access is refused even if the model names it', async () => {
    const t = setup({ label: 'question', sources: () => ['manual_search'] });
    t.script([{ tool: 'analytics_ai_spend', input: {} }]);
    await t.service.composer(OTHER, { words: 'What did AI cost last month?' });
    expect(t.outcomes[0]).toEqual({ refused: 'not_allowed' });
    expect(t.research.run).not.toHaveBeenCalled();
  });

  it('an analytics reader gets the three aggregate tools', async () => {
    const t = setup({
      label: 'question',
      sources: () => [
        'analytics_usage',
        'analytics_language_quality',
        'analytics_ai_spend',
      ],
    });
    await t.service.composer(PO, { words: 'How many roleplays last month?' });
    expect(tokenTools(t)).toEqual(
      expect.arrayContaining([
        'analytics_usage',
        'analytics_language_quality',
        'analytics_ai_spend',
      ]),
    );
  });

  it('without PRODUCT_HUB nothing runs at all', async () => {
    const t = setup({
      label: 'question',
      toggle: () => false,
      sources: () => ['manual_search'],
    });
    await expect(
      t.service.composer(OWNER, { words: 'How does an idea lock?' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.ai.run).not.toHaveBeenCalled();
    expect(t.research.run).not.toHaveBeenCalled();
  });
});

describe('hub_waiting_on_me agrees with the Needs you page', () => {
  it('reports what Needs you counts, its unread updates, and own-idea questions apart', async () => {
    const t = setup({ label: 'question' });
    // The prod case: Needs you is empty with 3 unread updates; two of the owner's own ideas ask.
    t.needsYou.list.mockResolvedValueOnce({
      items: [],
      betDecisions: [],
      leaderDecisions: [],
      updates: [{}, {}, {}],
      unread: 3,
    });
    t.world.ownQuestions = [
      {
        id: 'q1',
        ideaId: IDEA_PRIVATE,
        ideaTitle: 'Private idea',
        text: 'Who is this for?',
        since: new Date('2026-12-10'),
      },
      {
        id: 'q2',
        ideaId: IDEA_OTHER_OWN,
        ideaTitle: 'Another',
        text: 'What changes?',
        since: new Date('2026-12-11'),
      },
    ];
    t.script([{ tool: 'hub_waiting_on_me', input: {} }]);
    await t.service.composer(OWNER, { words: "What's waiting on me?" });
    expect(t.needsYou.list).toHaveBeenCalledWith(OWNER);
    const out = t.outcomes[0] as {
      needsYou: { waitingCount: number; unreadUpdates: number };
      onYourOwnIdeas: { count: number };
      plainSummary: string;
    };
    expect(out.needsYou).toMatchObject({ waitingCount: 0, unreadUpdates: 3 });
    expect(out.onYourOwnIdeas.count).toBe(2);
    expect(out.plainSummary).toBe(
      "Needs you: nothing is waiting on you. 3 unread updates on the Needs you page. Separately, the Hub is asking 2 questions on your own ideas; you answer them on the idea's page, and Needs you doesn't count them.",
    );
  });

  it('counts held cards, decisions and leader choices exactly as the page does', async () => {
    const t = setup({ label: 'question' });
    t.needsYou.list.mockResolvedValueOnce({
      items: [
        {
          id: 'card-1',
          ideaId: IDEA_HELD,
          ideaTitle: 'Held idea',
          question: { text: 'How many?' },
          from: { name: 'Owner' },
          heldSince: new Date(),
        },
      ],
      betDecisions: [
        {
          id: 'bet-1',
          ideaId: IDEA_OPP,
          ideaTitle: 'Opp idea',
          owner: { name: 'Owner' },
          createdAt: new Date(),
        },
      ],
      leaderDecisions: [
        {
          code: 'OPP-0142',
          ideaId: IDEA_OPP,
          title: 'Funder reports export',
          text: 'OPP-0142 "Funder reports export" needs a leader. You choose it.',
          since: new Date(),
        },
      ],
      updates: [],
      unread: 0,
    });
    t.script([{ tool: 'hub_waiting_on_me', input: {} }]);
    await t.service.composer(HOLDER, { words: "What's waiting on me?" });
    const out = t.outcomes[0] as {
      needsYou: { waitingCount: number; items: { kind: string }[] };
      plainSummary: string;
    };
    expect(out.needsYou.waitingCount).toBe(3);
    expect(out.needsYou.items.map((i) => i.kind)).toEqual([
      'question_passed_to_you',
      'decision',
      'choose_leader',
    ]);
    expect(out.plainSummary).toBe(
      'Needs you: 3 things are waiting on you. No unread updates.',
    );
  });
});

describe('the composer: a kind picked on Home (12-15)', () => {
  it('a note is saved as it is, answered by nothing, and logged without asking a model', async () => {
    const t = setup({ label: 'idea' });
    const out = await t.service.composer(OWNER, {
      words: 'Trainers want to replay just the upset part',
      source: 'spoken',
      kind: 'note',
    });
    expect(out).toMatchObject({
      reading: 'note',
      note: {
        body: 'Trainers want to replay just the upset part',
        source: 'person',
        input: 'spoken',
      },
    });
    expect(t.notesStore.rows).toHaveLength(1);
    expect(t.classifier.classify).not.toHaveBeenCalled();
    expect(t.captures.capture).not.toHaveBeenCalled();
    expect(t.ai.run).not.toHaveBeenCalled();
    expect(t.bugs.file).not.toHaveBeenCalled();
    expect(t.world.decisions[0]).toMatchObject({
      label: 'note',
      model: null,
      error: 'picked',
    });
  });

  it('a note never switches to another reading', async () => {
    const t = setup();
    const out = await t.service.composer(OWNER, {
      words: 'A note',
      kind: 'note',
    });
    await expect(
      t.service.switchReading(OWNER, out.decisionId, {
        to: 'idea',
        words: 'A note',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(t.captures.capture).not.toHaveBeenCalled();
  });

  it('Opportunity captures the idea (its interview starts on Home) without the classifier', async () => {
    const t = setup({ label: 'question' });
    const out = await t.service.composer(OWNER, {
      words: 'Trainers retype quiz scores',
      kind: 'opportunity',
    });
    expect(out.reading).toBe('idea');
    expect(t.captures.capture).toHaveBeenCalled();
    expect(t.classifier.classify).not.toHaveBeenCalled();
    expect(t.world.decisions[0]).toMatchObject({
      label: 'idea',
      error: 'picked',
    });
  });

  it('Question is answered (answer mode) even when the classifier would have said idea', async () => {
    const t = setup({ label: 'idea' });
    const out = await t.service.composer(OWNER, {
      words: 'archive OPP-0142',
      kind: 'question',
    });
    expect(out).toHaveProperty('answer');
    expect(out).not.toHaveProperty('request');
    expect(t.classifier.classify).not.toHaveBeenCalled();
    expect(t.captures.capture).not.toHaveBeenCalled();
  });

  it('Bug is filed to Bug Hunter even with "Home reports bugs" off', async () => {
    const t = setup({ label: 'idea', bugsOn: false });
    const out = await t.service.composer(
      OWNER,
      { words: 'The export button does nothing', kind: 'bug' },
      new Date(),
      'tenant-1',
    );
    expect(t.bugs.file).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, tenantId: 'tenant-1' }),
    );
    expect(out).toMatchObject({ reading: 'broken', bug: { id: 'report-1' } });
    expect(t.classifier.classify).not.toHaveBeenCalled();
    expect(t.captures.capture).not.toHaveBeenCalled();
  });

  it('a picked kind does not count against the daily classifier cap', async () => {
    const t = setup({ label: 'idea' });
    await t.service.composer(OWNER, { words: 'One', kind: 'opportunity' });
    expect(t.world.decisions[0]).toMatchObject({ model: null });
  });

  it('with no kind the classifier still reads it, as before', async () => {
    const t = setup({ label: 'idea' });
    await t.service.composer(OWNER, { words: 'Trainers retype quiz scores' });
    expect(t.classifier.classify).toHaveBeenCalled();
  });

  it('my notes join Recent chats, tagged note; a withdrawn one leaves', async () => {
    const t = setup();
    const out = await t.service.composer(OWNER, {
      words: 'Learners skip the debrief',
      kind: 'note',
    });
    const chats = await t.service.questionChats(OWNER);
    expect(chats).toContainEqual(
      expect.objectContaining({
        id: (out as { note: { id: string } }).note.id,
        title: 'Learners skip the debrief',
        kind: 'note',
      }),
    );
    expect(await t.service.questionChats(OTHER)).toEqual([]);
    t.notesStore.rows[0].withdrawnAt = new Date();
    expect(await t.service.questionChats(OWNER)).toEqual([]);
  });

  it('without PRODUCT_HUB a note is refused and nothing is saved', async () => {
    const t = setup({ toggle: () => false });
    await expect(
      t.service.composer(OWNER, { words: 'A note', kind: 'note' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.notesStore.rows).toHaveLength(0);
  });
});

describe("the composer: Home's one box (12-18)", () => {
  it('a clear note is saved, nothing answers it, and the model is logged', async () => {
    const t = setup({ kinds: { note: 0.91, question: 0.06, broken: 0.03 } });
    const out = await t.service.composer(OWNER, {
      words: 'Trainers want to replay just the upset part',
      kind: 'auto',
    });
    expect(out).toMatchObject({ reading: 'note', confidence: 0.91 });
    expect(t.notesStore.rows).toHaveLength(1);
    expect(t.classifier.classify).not.toHaveBeenCalled();
    expect(t.ai.run).not.toHaveBeenCalled();
    expect(t.world.decisions[0]).toMatchObject({
      label: 'note',
      modelLabel: 'note',
      model: 'typesafe/jev-1.14.0',
      error: 'auto',
    });
  });

  it('a clear question is answered by the Hub', async () => {
    const t = setup({ kinds: { question: 0.88, note: 0.12 } });
    const out = await t.service.composer(OWNER, {
      words: 'How many ideas are in interview?',
      kind: 'auto',
    });
    expect(out.reading).toBe('question');
    expect(t.ai.run).toHaveBeenCalled();
    expect(t.notesStore.rows).toHaveLength(0);
  });

  it('below the bar nothing happens: the person picks, most likely first', async () => {
    const t = setup({ kinds: { note: 0.45, question: 0.4, broken: 0.15 } });
    const out = await t.service.composer(OWNER, {
      words: 'the summaries thing',
      kind: 'auto',
    });
    expect(out).toMatchObject({
      reading: 'unsure',
      choices: ['note', 'question', 'bug'],
    });
    expect(t.notesStore.rows).toHaveLength(0);
    expect(t.ai.run).not.toHaveBeenCalled();
    expect(t.bugs.file).not.toHaveBeenCalled();
    expect(t.world.decisions[0]).toMatchObject({
      label: 'unsure',
      error: 'unsure',
    });
  });

  it('no answer from the model asks the person too, never guesses', async () => {
    const t = setup();
    const out = await t.service.composer(OWNER, { words: 'x', kind: 'auto' });
    expect(out).toMatchObject({ reading: 'unsure' });
    expect(t.world.decisions[0]).toMatchObject({
      label: 'unsure',
      error: 'OpenRouter answered 503',
    });
  });

  it('a clear bug is filed only with "Home reports bugs" on; off, the person picks', async () => {
    const off = setup({ kinds: { broken: 0.93, note: 0.07 } });
    const asked = await off.service.composer(OWNER, {
      words: 'The debrief PDF downloads blank',
      kind: 'auto',
    });
    expect(asked).toMatchObject({
      reading: 'unsure',
      choices: ['bug', 'note', 'question'],
    });
    expect(off.bugs.file).not.toHaveBeenCalled();
    const on = setup({ kinds: { broken: 0.93, note: 0.07 }, bugsOn: true });
    const filed = await on.service.composer(OWNER, {
      words: 'The debrief PDF downloads blank',
      kind: 'auto',
    });
    expect(filed.reading).toBe('broken');
    expect(on.bugs.file).toHaveBeenCalled();
  });

  it('"This was a question" withdraws the note the box saved and answers it', async () => {
    const t = setup({ kinds: { note: 0.8, question: 0.2 } });
    const words = 'Do trainers replay roleplays?';
    const out = (await t.service.composer(OWNER, { words, kind: 'auto' })) as {
      decisionId: string;
      note: { id: string };
    };
    const fixed = await t.service.switchReading(OWNER, out.decisionId, {
      to: 'question',
      words,
      noteId: out.note.id,
    });
    expect(fixed.reading).toBe('question');
    expect(t.notesStore.rows[0].withdrawnAt).toBeTruthy();
    expect(t.ai.run).toHaveBeenCalled();
    expect(t.world.decisions[0]).toMatchObject({
      outcome: 'switch',
      switchedTo: 'question',
    });
  });

  it('"Save as a note" keeps a message the box answered as a question', async () => {
    const t = setup({ kinds: { question: 0.7, note: 0.3 } });
    const words = 'Supervisors want voice feedback';
    const out = await t.service.composer(OWNER, { words, kind: 'auto' });
    const fixed = await t.service.switchReading(OWNER, out.decisionId, {
      to: 'note',
      words,
    });
    expect(fixed).toMatchObject({ reading: 'note', note: { body: words } });
    expect(t.world.decisions[0]).toMatchObject({ switchedTo: 'note' });
  });

  it('a picked note still never switches, and a picked question never becomes a note', async () => {
    const t = setup({ label: 'question' });
    const note = await t.service.composer(OWNER, {
      words: 'A note',
      kind: 'note',
    });
    await expect(
      t.service.switchReading(OWNER, note.decisionId, {
        to: 'question',
        words: 'A note',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const q = await t.service.composer(OWNER, {
      words: 'A question?',
      kind: 'question',
    });
    await expect(
      t.service.switchReading(OWNER, q.decisionId, {
        to: 'note',
        words: 'A question?',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
