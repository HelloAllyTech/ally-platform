import axios from 'axios';
import { DebriefPmAgentService } from '../service/debrief-pm-agent.service';
import { DebriefBuilderRequesterService } from '../service/debrief-builder-requester.service';
import { builderProgressStage } from '../util/debrief-builder-progress.util';
import {
  builderRequesters,
  DEBRIEF_PM_AGENT_REQUESTER,
} from '../../builder/util/builder-requesters.registry';

jest.mock('axios');
const post = axios.post as jest.MockedFunction<typeof axios.post>;

const IDEA = '11111111-1111-1111-1111-111111111111';
const SESSION = '22222222-2222-2222-2222-222222222222';
const QUOTE = 'she said nothing after the call ended at all';

const handoff = (over: Record<string, unknown> = {}) => ({
  kind: 'builder',
  status: 'waiting',
  problem: 'The Analyst cannot read the post-session voice-note.',
  evidenceSummary: '9 reviewer comments this month name it.',
  expectedEffect: 'Fewer missed-moment comments.',
  acceptanceChecks: ['The tool is read-only'],
  ...over,
});

const idea = (over: Record<string, any> = {}) => ({
  id: IDEA,
  text: 'Let the Analyst read the voice-note',
  status: 'proposed',
  change: { route: 'B', ideaKind: 'needs_code' },
  evidence: { handoff: handoff() },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});

/** A PM agent service with only what approveHandoff reaches. */
function pmService(services: Record<string, any>, role = 'builder') {
  const query = jest.fn<Promise<any>, [string, any[]?]>(async (sql: string) =>
    sql.includes('roadmap_product_goals') ? [{ name: 'Activation' }] : [],
  );
  const moduleRef = {
    get: jest.fn((cls: { name: string }) =>
      cls.name === 'RoadmapRoleService'
        ? { roleOf: async () => role }
        : services[cls.name],
    ),
  };
  const svc = new DebriefPmAgentService(
    { query } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    moduleRef as any,
  );
  return { svc, query };
}

const roadmapServices = (over: Record<string, any> = {}) => ({
  RoadmapOpportunityService: {
    create: jest.fn(async () => ({ id: 'opp-1', code: 'OPP-0950' })),
    createBugReport: jest.fn(async () => ({ id: 'bug-1' })),
  },
  RoadmapAiService: { findDuplicates: jest.fn(async () => ({ matches: [] })) },
  RoadmapInboxService: { deliver: jest.fn(async () => [9]) },
  ...over,
});

describe('hand-offs never start on their own (US-59)', () => {
  it('the PM agent no longer has an automatic start or an owner of record (US-57)', () => {
    const { svc } = pmService(roadmapServices());
    expect((svc as any).autoStartHandoff).toBeUndefined();
    expect((svc as any).ownerOfRecord).toBeUndefined();
  });
});

describe('approveHandoff: needs-code goes to Roadmap review (US-56, US-11)', () => {
  it('files an idea from the Debrief door, in review, by the approver, and starts nothing', async () => {
    const services = roadmapServices();
    const { svc, query } = pmService(services);

    const out = await svc.approveHandoff(idea(), 7);

    expect(out).toEqual({ stage: 'roadmap', id: 'opp-1', code: 'OPP-0950' });
    expect(services.RoadmapOpportunityService.create).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        productGoal: 'Activation',
        description: expect.stringContaining('Acceptance checks'),
      }),
      expect.objectContaining({ source: 'debrief' }),
    );
    // In review, with the approver recorded as accepter and the Owners told.
    const review = query.mock.calls.find((c) =>
      String(c[0]).includes('"reviewState" = $2'),
    );
    expect(review?.[1]).toEqual(['opp-1', 'pending', 7]);
    expect(services.RoadmapInboxService.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'submitted', itemId: 'opp-1' }),
    );
    const stored = query.mock.calls
      .filter((c) => c[1]?.[1] === 'handoff')
      .map((c) => JSON.parse(c[1]![2]));
    expect(stored.pop()).toMatchObject({
      status: 'filed',
      filedId: 'opp-1',
      filedCode: 'OPP-0950',
      decidedBy: 7,
    });
  });

  it('does not file a hand-off the Roadmap already has, and says which idea it matches', async () => {
    const services = roadmapServices({
      RoadmapAiService: {
        findDuplicates: jest.fn(async () => ({
          matches: [{ id: 'opp-9', reason: 'same voice-note tool' }],
        })),
      },
    });
    const { svc, query } = pmService(services);
    query.mockImplementation(async (sql: string) =>
      sql.includes('roadmap_product_goals')
        ? [{ name: 'Activation' }]
        : sql.includes('FROM roadmap_opportunities')
          ? [{ id: 'opp-9', code: 'OPP-0009' }]
          : [],
    );

    const out = await svc.approveHandoff(idea(), 7);

    expect(out).toMatchObject({ stage: 'roadmap_duplicate', code: 'OPP-0009' });
    expect(services.RoadmapOpportunityService.create).not.toHaveBeenCalled();
    const stored = query.mock.calls
      .filter((c) => c[1]?.[1] === 'handoff')
      .map((c) => JSON.parse(c[1]![2]));
    expect(stored.pop()).toMatchObject({
      status: 'duplicate',
      duplicateOf: { code: 'OPP-0009' },
    });
  });

  it('a defect still becomes a bug report, by the approver', async () => {
    const services = roadmapServices();
    const { svc } = pmService(services);
    const defect = idea({
      change: { route: 'C', ideaKind: 'defect' },
      evidence: {
        handoff: handoff({
          kind: 'bug_hunter',
          summary: 'Crash on save, 12 runs.',
        }),
      },
    });

    expect(await svc.approveHandoff(defect, 7)).toMatchObject({
      stage: 'bug_hunter',
      id: 'bug-1',
    });
  });
});

describe('approving a hand-off needs the Builder or Owner role (US-56)', () => {
  const approveAs = (role: string) => {
    const { svc, query } = pmService(roadmapServices(), role);
    query.mockImplementation(async (sql: string) =>
      sql.includes('FROM agent_lessons WHERE id')
        ? [idea()]
        : sql.includes('roadmap_product_goals')
          ? [{ name: 'Activation' }]
          : [],
    );
    return svc.approve(IDEA, 7);
  };

  it.each(['none', 'viewer', 'idea'])('%s is refused', async (role) => {
    await expect(approveAs(role)).rejects.toThrow(/Builder or Owner role/);
  });

  it.each(['builder', 'owner'])('%s may approve', async (role) => {
    await expect(approveAs(role)).resolves.toMatchObject({ stage: 'roadmap' });
  });

  it('a filing that fails is kept on the hand-off so Needs you shows it (US-58)', async () => {
    const services = roadmapServices();
    services.RoadmapOpportunityService.create.mockRejectedValue(
      new Error('Roadmap is down'),
    );
    const { svc, query } = pmService(services);
    query.mockImplementation(async (sql: string) =>
      sql.includes('FROM agent_lessons WHERE id')
        ? [idea()]
        : sql.includes('roadmap_product_goals')
          ? [{ name: 'Activation' }]
          : [],
    );

    await expect(svc.approve(IDEA, 7)).rejects.toThrow('Roadmap is down');

    const stored = query.mock.calls
      .filter((c) => c[1]?.[1] === 'handoff')
      .map((c) => JSON.parse(c[1]![2]));
    expect(stored.pop()).toMatchObject({
      status: 'waiting',
      lastError: { message: 'Roadmap is down' },
    });
  });
});

describe('builderProgressStage', () => {
  it.each([
    ['INTERVIEWING', [], 'interviewing'],
    ['PRD_READY', [], 'interviewing'],
    ['BUILDING', [], 'building'],
    ['WAITING_FOR_INPUT', [], 'building'],
    ['BUILDING', [{ state: 'open', merged: false }], 'pr_open'],
    ['COMPLETED', [{ state: 'open', merged: false }], 'pr_open'],
    ['COMPLETED', [{ state: 'closed', merged: true }], 'merged'],
    [
      'COMPLETED',
      [
        { state: 'closed', merged: true },
        { state: 'open', merged: false },
      ],
      'pr_open',
    ],
    ['COMPLETED', [{ state: 'closed', merged: false }], 'closed'],
    ['COMPLETED', [], 'closed'],
    ['FAILED', [], 'closed'],
    ['CANCELLED', [], 'closed'],
    [null, [], 'closed'],
  ])('%s with %j → %s', (status, prs, stage) => {
    expect(builderProgressStage(status as any, prs as any)).toBe(stage);
  });
});

describe('DebriefBuilderRequesterService: the Debrief PM agent answers Builder', () => {
  const question = {
    id: 'q1',
    prompt: 'Should the tool write anything?',
    kind: 'single',
    options: [
      { id: 'ro', label: 'Read-only' },
      { id: 'rw', label: 'Read and write' },
    ],
  };

  function setup(
    opts: {
      idea?: Record<string, any>;
      enabled?: boolean;
      pending?: { questions: any[]; brief: boolean };
    } = {},
  ) {
    const current = opts.idea ?? {
      ...idea({ status: 'approved' }),
      evidence: {
        handoff: handoff({
          status: 'filed',
          filedId: SESSION,
          answerer: 'pm_agent',
          decidedBy: 7,
        }),
      },
    };
    const evidence: Record<string, any>[] = [];
    const pm = {
      getIdea: jest.fn(async () => current),
      writeEvidence: jest.fn(async (_id: string, key: string, v: any) => {
        evidence.push({ key, ...JSON.parse(JSON.stringify(v)) });
      }),
      audit: jest.fn(async () => undefined),
      learningBudgetThisMonth: jest.fn(async () => 50),
      learningSpentThisMonth: jest.fn(async () => 1),
    };
    const ai = {
      getPromptOverrides: jest.fn(async () => ({
        ally_ai_debrief_pm_builder_answers_system: { prompt: 'LIVE' },
      })),
    };
    const decisions = {
      pendingInterview: jest.fn(
        async () => opts.pending ?? { questions: [question], brief: false },
      ),
      answer: jest.fn(async () => ({ ok: true, outcome: 'turn_started' })),
    };
    const svc = new DebriefBuilderRequesterService(
      { query: jest.fn(async () => []) } as any,
      { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
      pm as any,
      { knownTexts: jest.fn(async () => [QUOTE]) } as any,
      {
        get: jest.fn(async () => ({
          pmAgentEnabled: opts.enabled ?? true,
          pmAgentRunCapUsd: 5,
        })),
      } as any,
      {
        get: jest.fn((cls: { name: string }) =>
          cls.name === 'AiService' ? ai : decisions,
        ),
      } as any,
    );
    return { svc, pm, decisions, evidence, ai };
  }

  const reply = (a: Record<string, unknown>, status = 'finished') =>
    post.mockResolvedValueOnce({
      data: {
        status,
        answers: [
          {
            question_id: 'q1',
            can_answer: true,
            selected_option_ids: [],
            answer: '',
            reason: '',
            ...a,
          },
        ],
        estimated_cost_usd: 0.002,
        model: 'gemini-2.5-pro',
      },
    } as any);

  beforeEach(() => post.mockReset());

  it('registers itself as the Debrief PM agent requester', () => {
    builderRequesters.clear();
    const { svc } = setup();
    svc.onModuleInit();
    expect(builderRequesters.get(DEBRIEF_PM_AGENT_REQUESTER)).not.toBeNull();
    builderRequesters.clear();
  });

  it('answers from the brief, as the requester, and records the answer', async () => {
    const { svc, decisions, evidence } = setup();
    reply({
      selected_option_ids: ['ro', 'made-up'],
      answer: 'Read-only, per the acceptance checks.',
    });
    await svc.turnEnded(SESSION, IDEA);

    const body = post.mock.calls[0][1] as any;
    expect(post.mock.calls[0][0]).toBe(
      'http://ai/api/v1/pm-agent/builder-answers',
    );
    expect(body.questions).toEqual([
      expect.objectContaining({ id: 'q1', prompt: question.prompt }),
    ]);
    expect(body.budget_usd).toBeGreaterThan(0);
    expect(body.budget_usd).toBeLessThanOrEqual(0.1);
    expect(decisions.answer).toHaveBeenCalledWith(
      `question:${SESSION}:q1`,
      {
        selectedOptionIds: ['ro'],
        message:
          'From the Debrief PM agent: Read-only, per the acceptance checks.',
      },
      7,
      { surface: 'requester' },
    );
    expect(evidence.pop()).toMatchObject({
      key: 'builder',
      answers: [
        { questionId: 'q1', answer: expect.stringContaining('Read-only') },
      ],
      escalated: [],
    });
  });

  it('sends the live Skills Store instructions with the question', async () => {
    const { svc, ai } = setup();
    reply({ answer: 'Read-only.' });
    await svc.turnEnded(SESSION, IDEA);
    expect(ai.getPromptOverrides).toHaveBeenCalledWith([
      'ally_ai_debrief_pm_builder_answers_system',
    ]);
    expect((post.mock.calls[0][1] as any).prompts).toEqual({
      ally_ai_debrief_pm_builder_answers_system: { prompt: 'LIVE' },
    });
  });

  it('leaves the question for the person when the Skills Store cannot be read', async () => {
    const { svc, ai, decisions, evidence } = setup();
    ai.getPromptOverrides.mockRejectedValueOnce(new Error('store down'));
    await svc.turnEnded(SESSION, IDEA);
    expect(post).not.toHaveBeenCalled();
    expect(decisions.answer).not.toHaveBeenCalled();
    expect(evidence.pop()!.escalated[0].reason).toMatch(/could not answer/);
  });

  it("escalates what it can't answer, leaving the question for the person", async () => {
    const { svc, decisions, evidence } = setup();
    reply({
      can_answer: false,
      reason: 'The brief does not say who may see it.',
    });
    await svc.turnEnded(SESSION, IDEA);
    expect(decisions.answer).not.toHaveBeenCalled();
    expect(evidence.pop()).toMatchObject({
      key: 'builder',
      answers: [],
      escalated: [
        {
          questionId: 'q1',
          reason: 'The brief does not say who may see it.',
        },
      ],
    });
  });

  it('never sends an answer that quotes a learner', async () => {
    const { svc, decisions, evidence } = setup();
    reply({ answer: `Because ${QUOTE}, read-only.` });
    await svc.turnEnded(SESSION, IDEA);
    expect(decisions.answer).not.toHaveBeenCalled();
    const rec = evidence.pop()!;
    expect(JSON.stringify(rec)).not.toContain(QUOTE);
    expect(rec.escalated[0].reason).toMatch(/quoted someone/);
  });

  it('strips learner quotes from the brief it sends', async () => {
    const quoted = {
      ...idea({ status: 'approved' }),
      evidence: {
        handoff: handoff({
          status: 'filed',
          filedId: SESSION,
          answerer: 'pm_agent',
          decidedBy: 7,
          evidenceSummary: `A reviewer noted ${QUOTE} in 9 debriefs.`,
          problem: 'The Analyst misses "what she said afterwards" entirely.',
        }),
      },
    };
    const { svc } = setup({ idea: quoted });
    reply({ answer: 'Read-only.' });
    await svc.turnEnded(SESSION, IDEA);
    const brief = JSON.stringify((post.mock.calls[0][1] as any).brief);
    expect(brief).not.toContain(QUOTE);
    expect(brief).not.toContain('what she said afterwards');
  });

  it('leaves a question it already escalated, and a situation brief, to the person', async () => {
    const escalated = {
      ...idea({ status: 'approved' }),
      evidence: {
        handoff: handoff({
          status: 'filed',
          filedId: SESSION,
          answerer: 'pm_agent',
          decidedBy: 7,
        }),
        builder: {
          answers: [],
          escalated: [{ questionId: 'q1', question: 'x', reason: 'y', at: '' }],
          costUsd: 0,
        },
      },
    };
    await setup({ idea: escalated }).svc.turnEnded(SESSION, IDEA);
    await setup({ pending: { questions: [], brief: true } }).svc.turnEnded(
      SESSION,
      IDEA,
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('does nothing when the person chose to answer', async () => {
    const mine = {
      ...idea({ status: 'approved' }),
      evidence: {
        handoff: handoff({
          status: 'filed',
          filedId: SESSION,
          answerer: 'person',
        }),
      },
    };
    const { svc, decisions } = setup({ idea: mine });
    await svc.turnEnded(SESSION, IDEA);
    expect(decisions.pendingInterview).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('escalates without a model call while the Debrief PM agent is switched off', async () => {
    const { svc, evidence } = setup({ enabled: false });
    await svc.turnEnded(SESSION, IDEA);
    expect(post).not.toHaveBeenCalled();
    expect(evidence.pop()!.escalated[0].reason).toMatch(/switched off/);
  });
});

/** The idea card shows Builder's own options and answers in the feed's shape. */
describe('the idea card answers Builder with its options', () => {
  const question = {
    id: 'q1',
    prompt: 'Should the tool write anything?',
    kind: 'singleSelect',
    options: [
      {
        id: 'ro',
        label: 'Read-only',
        description: 'Safest',
        recommended: true,
      },
      { id: 'rw', label: 'Read and write' },
    ],
  };
  function setup() {
    const current = {
      ...idea({ status: 'approved' }),
      evidence: {
        handoff: handoff({
          status: 'filed',
          filedId: SESSION,
          answerer: 'person',
          decidedBy: 7,
        }),
      },
    };
    const decisions = {
      pendingInterview: jest.fn(async () => ({
        questions: [question],
        brief: false,
      })),
      answer: jest.fn(async () => ({ ok: true, outcome: 'turn_started' })),
    };
    const query = jest.fn(async (sql: string) =>
      sql.includes('FROM builder_sessions') ? [{ status: 'INTERVIEWING' }] : [],
    );
    const svc = new DebriefBuilderRequesterService(
      { query } as any,
      {} as any,
      { getIdea: jest.fn(async () => current) } as any,
      {} as any,
      {} as any,
      { get: jest.fn(() => decisions) } as any,
    );
    return { svc, decisions };
  }

  it("carries Builder's options, selection and free-text rule in the progress payload", async () => {
    const { svc } = setup();
    const view = await svc.progress(IDEA);
    expect(view.waiting).toEqual({
      kind: 'question',
      questionId: 'q1',
      prompt: question.prompt,
      options: question.options,
      selection: 'single',
      minSelections: null,
      allowCustom: true,
      customPlaceholder: 'Your own answer…',
      reason: null,
    });
  });

  it('sends a picked option exactly as the Builder feed does', async () => {
    const { svc, decisions } = setup();
    await svc.answerAsPerson(IDEA, 7, 'q1', { selectedOptionIds: ['ro'] });
    expect(decisions.answer).toHaveBeenCalledWith(
      `question:${SESSION}:q1`,
      { selectedOptionIds: ['ro'] },
      7,
      { surface: 'session' },
    );
  });

  it('sends "Something else" words as the feed does, and the old text form as message', async () => {
    const { svc, decisions } = setup();
    await svc.answerAsPerson(IDEA, 7, 'q1', {
      customValues: ['Read-only, but log it'],
      message: 'Read-only, but log it',
    });
    expect(decisions.answer).toHaveBeenLastCalledWith(
      `question:${SESSION}:q1`,
      {
        customValues: ['Read-only, but log it'],
        message: 'Read-only, but log it',
      },
      7,
      { surface: 'session' },
    );
    await svc.answerAsPerson(IDEA, 7, 'q1', { message: '  Just read  ' });
    expect(decisions.answer).toHaveBeenLastCalledWith(
      `question:${SESSION}:q1`,
      { message: 'Just read' },
      7,
      { surface: 'session' },
    );
  });
});
