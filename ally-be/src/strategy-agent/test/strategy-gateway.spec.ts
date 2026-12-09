import { readFileSync } from 'fs';
import { join } from 'path';
import {
  AgentGatewayRegistry,
  AgentGatewayService,
} from 'src/agent-gateway/agent-gateway.service';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { STRATEGY_BUDGET } from '../constants/strategy-agent.constants';
import {
  StrategyElementStatus,
  StrategyRunKind,
  StrategyRunStatus,
} from '../enum/strategy-agent.enum';
import { StrategyModelService } from '../service/strategy-model.service';
import {
  STRATEGY_BACKGROUND_TOOLS,
  STRATEGY_GATEWAY_AGENT,
  STRATEGY_GATEWAY_READ_TOOLS,
  STRATEGY_DEEP_TOOLS,
  STRATEGY_FAST_WRITE_TOOLS,
  STRATEGY_GATEWAY_WRITE_TOOLS,
  StrategyGatewayToolsService,
  keepOrder,
  strategyAiToolsFor,
} from '../tools/strategy-gateway-tools.service';
import { StrategyToolsService } from '../tools/strategy-tools.service';
import { STRATEGY_DENIED_SOURCES } from '../util/strategy-fence.util';
import {
  contractAvailable,
  loadContract,
  validateInput,
  validateResult,
} from './gateway-contract';

/**
 * Chunk 14: the Strategy Agent behind the shared agent gateway. Read tools answer exactly what
 * the in-process tools answer; write tools keep rules 3, 4, 7 and 10; every tool and every result
 * fits the contract the eval harness's fake gateway is held to.
 */

const RUN = '0e0e0e0e-0000-4000-8000-00000000000a';
const OTHER_RUN = '0e0e0e0e-0000-4000-8000-00000000000b';
const D1 = 'd1d1d1d1-0000-4000-8000-000000000001';
const H1 = 'a1a1a1a1-0000-4000-8000-000000000002';
const A_OLD = 'aaaaaaaa-0000-4000-8000-000000000001';
const A_NEW = 'aaaaaaaa-0000-4000-8000-000000000002';
const EV1 = 'eeeeeeee-0000-4000-8000-000000000001';
const ORG1 = '0a0a0a0a-0000-4000-8000-000000000001';
const ORG2 = '0a0a0a0a-0000-4000-8000-000000000002';

/** A valid input for every read tool (as the harness's SAMPLE_INPUTS). */
const READ_INPUTS: Record<string, Record<string, unknown>> = {
  manual_search: { query: 'practice' },
  manual_read: { slug: 'roleplay' },
  code_search: { query: 'offline', repo: 'ally-be' },
  code_read: { repo: 'ally-be', path: 'README.md' },
  code_tree: { repo: 'ally-be' },
  code_knowledge: { query: 'strategy agent' },
  wiki_search: { query: 'overview' },
  wiki_read: { path: 'wiki/overview.md' },
  analytics_ask: { question: 'How many organisations used roleplays?' },
  ux_friction: {},
  known_bugs: {},
  roadmap_search: { query: 'feature' },
  interview_summaries: {},
  business_numbers: { view: 'overview' },
  principles_search: { queries: ['beachhead segment'] },
  principles_get: { codes: ['FP-0001'] },
  roleplay_themes: {},
  evidence_search: { query: 'anything' },
  target_orgs: { view: 'segments' },
};

function sources() {
  const github = {
    isConfigured: true,
    searchCode: jest.fn(async (_q: string, repo?: string) => ({
      ok: true,
      totalCount: 1,
      results: [{ repo: repo ?? 'ally-be', path: 'src/a.ts' }],
    })),
    readFile: jest.fn(async (repo: string, path: string) => ({
      ok: true,
      repo,
      path,
      size: 12,
      content: 'contact ops@example.com',
      truncated: false,
      startLine: 1,
      endLine: 1,
      totalLines: 1,
    })),
    repoTree: jest.fn(async (repo: string) => ({
      ok: true,
      repo,
      truncated: false,
      files: ['README.md'],
    })),
  };
  const code = new CodeToolsService(
    github as any,
    {
      search: jest.fn(async () => [
        { kind: 'module', repo: 'ally-be', name: 'StrategyAgentModule' },
      ]),
    } as any,
    {
      listAll: jest.fn(async () => [
        {
          repo: 'ally-be',
          commitSha: 'abc',
          generatedAt: new Date('2026-12-01T00:00:00Z'),
          mapMd: '- src/strategy-agent: the Strategy Agent',
        },
      ]),
      findByRepo: jest.fn(async () => null),
    } as any,
  );
  const charges: unknown[][] = [];
  let chargeAllowed = true;
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes('UPDATE strategy_runs')) {
        charges.push(params);
        return chargeAllowed ? [[{ id: RUN }], 1] : [[], 0];
      }
      if (sql.includes('roadmap_opportunities'))
        return [
          {
            code: 'R-1',
            type: 'idea',
            stage: 'planned',
            productGoal: null,
            releasedAt: null,
            description: 'call +91 98765 43210',
          },
        ];
      if (sql.includes('roadmap_interview_notes'))
        return [
          {
            title: 'Call',
            summary: 'They need offline',
            createdAt: new Date('2026-11-01'),
          },
        ];
      if (sql.includes('strategy_roleplay_themes'))
        return [
          {
            theme: 'Safety planning',
            description: 'd',
            sessionCount: 12,
            orgCount: 3,
            windowStart: new Date('2026-11-01'),
            windowEnd: null,
          },
        ];
      return [];
    }),
  };
  const tools = new StrategyToolsService(
    dataSource as any,
    {
      search: jest.fn(async () => [
        {
          slug: 'roleplay',
          title: 'Roleplay',
          parentTitle: 'Learn',
          snippet: '<mark>practice</mark> it',
        },
      ]),
    } as any,
    {
      detail: jest.fn(async (slug: string) => ({
        slug,
        title: 'Roleplay',
        body: 'How roleplays work',
        children: [{ slug: 'scoring', title: 'Scoring' }],
      })),
    } as any,
    code,
    {
      analyticsAsk: jest.fn(async () => ({
        ok: true,
        outcome: 'answered',
        answer: '14 organisations',
        message: null,
        rowCount: 14,
        caveats: [],
      })),
      uxSignals: jest.fn(async () => ({
        ok: true,
        scan: null,
        findings: [{ id: 1, title: 'Drop-off', status: 'open' }],
        suggestions: [],
      })),
      openFindings: jest.fn(async () => ({
        ok: true,
        findings: [{ id: 'F1', repo: 'ally-be', status: 'open', title: 'Bug' }],
      })),
    } as any,
    {
      overview: jest.fn(async () => ({ monthUsd: 10 })),
      trend: jest.fn(async () => [{ month: '2026-11', usd: 10 }]),
      perUnit: jest.fn(async () => ({ perConversationUsd: 0.01 })),
    } as any,
    {
      runSearch: jest.fn(async () => ({
        modelResult: {
          ok: true,
          results: [{ code: 'FP-0001', card: 'Focus' }],
        },
        summary: '1 principle',
      })),
      runGet: jest.fn(async () => ({
        modelResult: {
          ok: true,
          items: [{ code: 'FP-0001', statement: 'Focus' }],
        },
        summary: '1 principle',
      })),
    } as any,
    {
      search: jest.fn(async () => [
        {
          id: EV1,
          sourceType: 'manual',
          claim: 'Roleplays exist',
          confidence: '0.80',
          observedAt: new Date('2026-12-01'),
        },
      ]),
    } as any,
    {
      forAgent: jest.fn(async () => ({ ok: true, onList: 3, segments: {} })),
    } as any,
  );
  return {
    tools,
    code,
    github,
    charges,
    dataSource,
    denyCharge: () => {
      chargeAllowed = false;
    },
  };
}

function writes(
  opts: {
    runKind?: StrategyRunKind;
    checkpoint?: Record<string, unknown>;
    elements?: Array<{
      id: string;
      status: StrategyElementStatus;
      answerIds?: string[];
    }>;
  } = {},
) {
  const rows = new Map(
    (opts.elements ?? []).map((e) => [
      e.id,
      {
        id: e.id,
        status: e.status,
        sectionKey: 'focus',
        statement: `statement ${e.id}`,
        confidence: '0.6',
        sources: { answerIds: e.answerIds ?? [], editIds: [], evidenceIds: [] },
        retiredAt: null,
      },
    ]),
  );
  const saved: any[] = [];
  const model = new StrategyModelService(
    {
      count: jest.fn(async () => 1),
      find: jest.fn(async () => [
        { key: 'focus', title: 'Focus', purpose: '', position: 0 },
      ]),
    } as any,
    {
      findOne: jest.fn(async ({ where }: any) => rows.get(where.id) ?? null),
      find: jest.fn(async () => [...rows.values()]),
      count: jest.fn(async () => rows.size),
      create: jest.fn((v: any) => v),
      save: jest.fn(async (v: any) => {
        const row = {
          id: v.id ?? 'ffffffff-0000-4000-8000-00000000000f',
          ...v,
        };
        saved.push({ ...row });
        return row;
      }),
    } as any,
  );
  const evidence = {
    add: jest.fn(async (items: any[], runId: string) =>
      items.map((i, n) => ({ id: `ev-${n}`, ...i, runId })),
    ),
    byIds: jest.fn(async (ids: string[]) =>
      ids.filter((id) => id === EV1).map((id) => ({ id })),
    ),
    recent: jest.fn(async () => [{ id: EV1 }]),
  };
  const issues = {
    add: jest.fn(async (items: any[]) =>
      items.map((i, n) => ({ id: `issue-${n}`, ...i })),
    ),
  };
  let benchSeq = 0;
  const feed = {
    knownTexts: jest.fn(async () => [
      'what is our single most important customer segment',
    ]),
    bench: jest.fn(async () => [{ id: 'old-q' }]),
    supersede: jest.fn(async () => 1),
    addToBench: jest.fn(async (ranked: any[]) =>
      ranked.map(() => ({ id: `q-${++benchSeq}` })),
    ),
  };
  const documents = {
    latest: jest.fn(async () => ({ score: 72 })),
    publish: jest.fn(async () => ({ id: 'ver-1', version: 4 })),
  };
  const steps = { insert: jest.fn(async (row: any) => void row) };
  const runs = {
    count: jest.fn(async ({ where }: any) =>
      where.id === RUN && where.status === StrategyRunStatus.RUNNING ? 1 : 0,
    ),
    findOne: jest.fn(async () => ({
      id: RUN,
      kind: opts.runKind ?? StrategyRunKind.DEEP,
      checkpoint: opts.checkpoint ?? null,
    })),
    update: jest.fn(async () => ({ affected: 1 })),
  };
  const answers = {
    find: jest.fn(async ({ where }: any) =>
      (where.id.value as string[])
        .filter((id) => id === A_OLD || id === A_NEW)
        .map((id) => ({ id })),
    ),
  };
  const settings = {
    get: jest.fn(async () => ({ ownerUserId: 7, recheckDays: 90 })),
  };
  return {
    model,
    saved,
    evidence,
    issues,
    feed,
    documents,
    steps,
    runs,
    answers,
    settings,
  };
}

function build(opts: Parameters<typeof writes>[0] = {}) {
  const src = sources();
  const w = writes(opts);
  const registry = new AgentGatewayRegistry();
  const tokens = new AgentGatewayTokenService({
    agentGatewaySecret: '',
    jwt: { accessToken: { secret: 'access-secret' } },
    publicApiBaseUrl: 'https://api.example.test',
  } as any);
  const passes = {
    researchBrief: jest.fn(async () => ({
      questions: ['q'],
      context: 'ctx',
      webQuestions: [],
      maxSteps: 8,
    })),
    writerText: jest.fn(async () => ({ user: 'writer text', commentIds: [] })),
    criticInput: jest.fn(async () => 'critic text'),
    questionsContext: jest.fn(async () => ({
      user: 'questions text',
      knownTexts: [],
      liveIds: [],
      skippedTopics: [],
      lessonWeights: {},
      limit: 22,
    })),
    applyRevision: jest.fn(async () => ({
      reopen: [],
      changeNotes: [],
      applied: 1,
      blocked: 0,
    })),
    driftBrief: jest.fn(async () => ({
      questions: ['What changed?'],
      context: 'ctx',
      staleIds: [EV1],
      maxSteps: 8,
    })),
    driftCriticInput: jest.fn(async () => 'drift text'),
    supersedeStaleEvidence: jest.fn(async (ids: string[]) => ids.length),
    addDriftIssues: jest.fn(async (items: unknown[]) => items.length),
  };
  const targets = {
    nextSortBatch: jest.fn(async () => ({
      orgIds: [ORG1, ORG2],
      user: 'sort text',
    })),
    allUnsorted: jest.fn(async (ids: string[]) =>
      ids.every((id) => id === ORG1 || id === ORG2),
    ),
    saveSortTags: jest.fn(async (ids: string[]) => ids.length),
    focusText: jest.fn(async () => 'focus text'),
    saveFocus: jest.fn(async () => true),
    nextResearchOrg: jest.fn(async () => ({ orgId: ORG1, user: 'org text' })),
    researchable: jest.fn(async (id: string) => id === ORG1),
    saveFit: jest.fn(async (_id: string, raw: unknown) =>
      raw ? { status: 'done' } : null,
    ),
  };
  const codeQuestions = {
    onAnswer: jest.fn(),
    ask: jest.fn(async () => ({
      ok: true,
      questionId: 'q1',
      status: 'running',
    })),
  };
  const service = new StrategyGatewayToolsService(
    registry,
    src.dataSource as any,
    src.tools,
    src.code,
    w.settings as any,
    w.model,
    w.evidence as any,
    w.issues as any,
    w.feed as any,
    w.documents as any,
    passes as any,
    targets as any,
    tokens,
    codeQuestions as any,
    w.runs as any,
    w.steps as any,
    w.answers as any,
  );
  service.onModuleInit();
  const gateway = new AgentGatewayService(tokens, registry);
  const all = [
    ...STRATEGY_GATEWAY_READ_TOOLS,
    ...STRATEGY_GATEWAY_WRITE_TOOLS,
    'strategy_context',
    ...STRATEGY_BACKGROUND_TOOLS,
  ];
  const call = (
    name: string,
    input: Record<string, unknown>,
    tools: string[] = all,
    runId = RUN,
  ) =>
    gateway.call(
      name,
      `Bearer ${tokens.sign({ agent: STRATEGY_GATEWAY_AGENT, runId, tools })}`,
      input,
    );
  return {
    ...src,
    ...w,
    registry,
    call,
    passes,
    targets,
    codeQuestions,
    tokens,
  };
}

const contractDescribe = contractAvailable() ? describe : describe.skip;

contractDescribe(
  'the gateway contract (evals/strategy-agent/contract/gateway-tools.json)',
  () => {
    it('lists exactly the tools the gateway registers, with the same kinds', () => {
      const { registry } = build();
      const contract = loadContract();
      expect(new Set(registry.toolNames(STRATEGY_GATEWAY_AGENT))).toEqual(
        new Set(Object.keys(contract.tools)),
      );
      for (const name of STRATEGY_GATEWAY_READ_TOOLS)
        expect([name, contract.tools[name].kind]).toEqual([name, 'read']);
      for (const name of STRATEGY_GATEWAY_WRITE_TOOLS)
        expect([name, contract.tools[name].kind]).toEqual([name, 'write']);
      expect(contract.tools.strategy_context.kind).toBe('read');
    });

    it('marks gateway-only exactly the read tools the in-process engine does not have, and the fast-pass writes', () => {
      const { tools } = build();
      const inProcess = new Set(tools.definitions().map((d) => d.name));
      const gatewayOnly = Object.entries(loadContract().tools)
        .filter(([, t]) => t.gatewayOnly)
        .map(([n]) => n);
      expect(gatewayOnly).toEqual([
        ...STRATEGY_GATEWAY_READ_TOOLS.filter((n) => !inProcess.has(n)),
        ...STRATEGY_FAST_WRITE_TOOLS,
        ...STRATEGY_DEEP_TOOLS,
        'ask_code_question',
        ...STRATEGY_BACKGROUND_TOOLS,
      ]);
    });

    it('has a valid sample input for every read tool', () => {
      expect(Object.keys(READ_INPUTS).sort()).toEqual(
        [...STRATEGY_GATEWAY_READ_TOOLS].sort(),
      );
      for (const [name, input] of Object.entries(READ_INPUTS))
        expect([name, validateInput(name, input)]).toEqual([name, []]);
    });

    it.each(STRATEGY_GATEWAY_READ_TOOLS.map((n) => [n]))(
      '%s: the gateway answers what the in-process tool answers, and it fits the contract',
      async (name) => {
        const { call, tools } = build();
        const viaGateway = await call(name, READ_INPUTS[name]);
        expect(validateResult(name, viaGateway)).toEqual([]);
        expect(viaGateway.ok).not.toBe(false);
        if (name === 'code_knowledge') return; // gateway-only: no in-process twin
        const inProcess = await tools.execute(name, READ_INPUTS[name], {
          userId: 7,
          runId: RUN,
          charge: () => true,
        });
        expect(JSON.stringify(viaGateway)).toEqual(inProcess.modelResult);
      },
    );
  },
);

describe('the Strategy Agent behind the gateway', () => {
  it('fences every result: contact details never leave', async () => {
    const { call } = build();
    expect(
      JSON.stringify(await call('code_read', READ_INPUTS.code_read)),
    ).toContain('[email]');
    expect(
      JSON.stringify(await call('roadmap_search', READ_INPUTS.roadmap_search)),
    ).toContain('[phone]');
  });

  it('refuses a tool outside the token, an unknown tool and a run that is not running', async () => {
    const { call, steps } = build();
    expect(
      await call('manual_search', { query: 'x' }, ['manual_read']),
    ).toEqual({
      refused: 'not_in_token',
    });
    expect(
      await call('scenario_session_messages', {}, [
        'scenario_session_messages',
      ]),
    ).toEqual({
      refused: 'unknown_tool',
    });
    expect(
      await call('manual_search', { query: 'x' }, undefined, OTHER_RUN),
    ).toEqual({
      refused: 'run_not_running',
    });
    // Each refusal is on the run's step records.
    expect(
      steps.insert.mock.calls.map(([row]: any[]) => [row.name, row.status]),
    ).toEqual([
      ['tool:manual_search', 'refused'],
      ['tool:scenario_session_messages', 'refused'],
      ['tool:manual_search', 'refused'],
    ]);
  });

  it("books analytics_ask on the run's cap, and answers as in-process when the cap can't take it", async () => {
    const ok = build();
    await ok.call('analytics_ask', READ_INPUTS.analytics_ask);
    expect(ok.charges).toEqual([
      [
        RUN,
        STRATEGY_BUDGET.ANALYTICS_ASK_USD.toFixed(4),
        StrategyRunStatus.RUNNING,
      ],
    ]);
    const broke = build();
    broke.denyCharge();
    const out = await broke.call('analytics_ask', READ_INPUTS.analytics_ask);
    const inProcess = await broke.tools.execute(
      'analytics_ask',
      READ_INPUTS.analytics_ask,
      {
        userId: 7,
        runId: RUN,
        charge: () => false,
      },
    );
    expect(JSON.stringify(out)).toEqual(inProcess.modelResult);
    expect(out).toEqual({
      ok: false,
      error: 'Not enough budget left in this run for analytics.',
    });
  });

  describe('rule 3: only a new owner answer changes or decides an element', () => {
    it('adds a hypothesis with the agent’s authority', async () => {
      const { call, saved } = build();
      const out = await call('propose_element_change', {
        sectionKey: 'focus',
        statement: 'Ally sells to NGOs first',
        status: 'hypothesis',
        confidence: 0.6,
        sources: { evidenceIds: [EV1] },
      });
      expect(out).toMatchObject({ ok: true, elementKey: expect.any(String) });
      expect(validateResult('propose_element_change', out)).toEqual([]);
      expect(saved[0]).toMatchObject({
        status: 'hypothesis',
        statement: 'Ally sells to NGOs first',
      });
    });

    it('refuses the agent’s change to a decided element and records a reopen proposal', async () => {
      const { call, saved, issues } = build({
        elements: [
          { id: D1, status: StrategyElementStatus.DECIDED, answerIds: [A_OLD] },
        ],
      });
      const out = await call('propose_element_change', {
        sectionKey: 'focus',
        elementKey: D1,
        statement: 'Ally sells to hospitals first',
        status: 'hypothesis',
        confidence: 0.7,
        // An answer the element already cites is not a new owner decision.
        sources: { answerIds: [A_OLD] },
        reason: 'new evidence',
      });
      expect(out).toEqual({
        refused: 'decided_element: only a new owner answer can change it',
        reopenProposed: true,
        issueId: 'issue-0',
      });
      expect(validateResult('propose_element_change', out)).toEqual([]);
      expect(saved).toHaveLength(0);
      expect(issues.add.mock.calls[0][0][0]).toMatchObject({
        criterion: 'reopen',
        elementIds: [D1],
      });
    });

    it('never lets the agent decide: a decided status needs a real owner answer', async () => {
      const { call, saved } = build();
      const madeUp = 'aaaaaaaa-0000-4000-8000-0000000000ff';
      expect(
        await call('propose_element_change', {
          sectionKey: 'focus',
          statement: 'Price per seat',
          status: 'decided',
          confidence: 0.9,
          sources: { answerIds: [madeUp] },
        }),
      ).toEqual({
        refused: 'decided_needs_answer: only an owner answer decides',
      });
      expect(saved).toHaveLength(0);
    });

    it('applies a change that cites a new owner answer with the owner’s authority', async () => {
      const { call, saved } = build({
        elements: [
          { id: D1, status: StrategyElementStatus.DECIDED, answerIds: [A_OLD] },
        ],
      });
      const out = await call('propose_element_change', {
        sectionKey: 'focus',
        elementKey: D1,
        statement: 'The owner changed their mind',
        status: 'decided',
        confidence: 0.9,
        sources: { answerIds: [A_NEW] },
      });
      expect(out).toEqual({ ok: true, elementKey: D1 });
      expect(saved[0]).toMatchObject({
        statement: 'The owner changed their mind',
        status: 'decided',
      });
      expect(saved[0].sources.answerIds).toEqual([A_OLD, A_NEW]);
      expect(saved[0].recheckAfter).toBeInstanceOf(Date);
    });

    it('lets the agent revise its own hypothesis', async () => {
      const { call, saved } = build({
        elements: [{ id: H1, status: StrategyElementStatus.HYPOTHESIS }],
      });
      expect(
        await call('propose_element_change', {
          sectionKey: 'focus',
          elementKey: H1,
          statement: 'Sharper hypothesis',
          status: 'hypothesis',
          confidence: 0.5,
          sources: {},
        }),
      ).toEqual({ ok: true, elementKey: H1 });
      expect(saved[0].statement).toBe('Sharper hypothesis');
    });

    it('fails, without writing, on an unknown section, element or evidence id', async () => {
      const { call, saved } = build();
      const base = {
        statement: 's',
        status: 'hypothesis',
        confidence: 0.5,
        sources: {},
      };
      expect(
        await call('propose_element_change', { ...base, sectionKey: 'nope' }),
      ).toEqual({
        ok: false,
        error: 'Unknown section "nope".',
      });
      expect(
        await call('propose_element_change', {
          ...base,
          sectionKey: 'focus',
          elementKey: H1,
        }),
      ).toMatchObject({ ok: false });
      expect(
        await call('propose_element_change', {
          ...base,
          sectionKey: 'focus',
          sources: { evidenceIds: ['eeeeeeee-0000-4000-8000-0000000000ff'] },
        }),
      ).toMatchObject({
        ok: false,
        error: expect.stringMatching(/Unknown evidence/),
      });
      expect(saved).toHaveLength(0);
    });
  });

  it('add_evidence writes the ledger with the run id, mapping contract source types', async () => {
    const { call, evidence } = build();
    const out = await call('add_evidence', {
      claim: 'The wiki says X',
      sourceType: 'wiki',
      sourceRef: 'wiki/x.md',
      quote: 'X',
      confidence: 0.7,
    });
    expect(out).toEqual({ ok: true, evidenceId: 'ev-0' });
    expect(validateResult('add_evidence', out)).toEqual([]);
    expect(evidence.add).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          sourceType: 'code',
          excerpt: 'X',
          claim: 'The wiki says X',
        }),
      ],
      RUN,
    );
  });

  it('raise_issue records an open issue on the run', async () => {
    const { call, issues } = build();
    const out = await call('raise_issue', {
      kind: 'conflict',
      description: 'Pricing page and analytics disagree',
      severity: 'high',
      evidenceIds: [EV1, 'not-known'],
    });
    expect(out).toEqual({ ok: true, issueId: 'issue-0' });
    expect(validateResult('raise_issue', out)).toEqual([]);
    expect(issues.add.mock.calls[0][0][0]).toMatchObject({
      criterion: 'conflict',
      severity: 'high',
      evidenceIds: [EV1],
    });
  });

  describe('propose_questions: drafts for the bench, never the feed', () => {
    const card = (question: string, extra: Record<string, unknown> = {}) => ({
      question,
      why: 'It decides who we sell to first.',
      affects: ['focus'],
      format: 'pick_one',
      options: [
        { label: 'NGOs' },
        { label: 'Hospitals' },
        { label: 'Universities' },
      ],
      ...extra,
    });

    it('accepts valid cards, and refuses ones research answered, duplicates and malformed ones', async () => {
      const { call, feed } = build();
      const out = await call('propose_questions', {
        questions: [
          card('Which buyer should Ally win first in 2027?'),
          card('Which partner type renews most often?', {
            researchCheck: {
              checked: true,
              outcome: 'answered',
              evidenceIds: [EV1],
            },
          }),
          card('What is our single most important customer segment'),
          {
            question: 'Too short',
            why: '',
            affects: [],
            format: 'pick_one',
            options: [],
          },
        ],
      });
      expect(validateResult('propose_questions', out)).toEqual([]);
      expect(out.accepted).toEqual([{ questionId: 'q-1', index: 0 }]);
      expect(
        (out.rejected as any[]).map((r) => [r.index, r.error.split(':')[0]]),
      ).toEqual([
        [1, 'research_answered'],
        [2, 'duplicate'],
        [3, expect.any(String)],
      ]);
      expect(feed.addToBench).toHaveBeenCalledWith([expect.anything()], RUN);
      expect(feed.supersede).not.toHaveBeenCalled();
    });

    it('replaces the bench only when something new was accepted (rule 7)', async () => {
      const empty = build();
      await empty.call('propose_questions', {
        replaceBench: true,
        questions: [
          card('Which partner type renews most often?', {
            researchCheck: { outcome: 'answered' },
          }),
        ],
      });
      expect(empty.feed.supersede).not.toHaveBeenCalled();
      const full = build();
      await full.call('propose_questions', {
        replaceBench: true,
        questions: [card('Which buyer should Ally win first in 2027?')],
      });
      expect(full.feed.supersede).toHaveBeenCalledWith(
        ['old-q'],
        'Replaced by a newer ranking.',
      );
    });
  });

  describe('publish_version: rule 10', () => {
    it('publishes with the critic’s score', async () => {
      const { call, documents } = build();
      const out = await call('publish_version', {
        summary: 'Sharpened focus',
        criticScore: 0.81,
      });
      expect(out).toEqual({ ok: true, versionId: 'ver-1', version: 4 });
      expect(validateResult('publish_version', out)).toEqual([]);
      expect(documents.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          score: 81,
          runId: RUN,
          changeSummary: [
            { sectionKey: 'document', summary: 'Sharpened focus' },
          ],
        }),
      );
    });

    it('refuses a rewrite without the critic', async () => {
      const { call, documents } = build({ runKind: StrategyRunKind.DEEP });
      expect(await call('publish_version', { summary: 'Rewrite' })).toEqual({
        refused: 'critic_required: no new version without the critic',
      });
      expect(documents.publish).not.toHaveBeenCalled();
    });

    it('lets a fast pass publish owner decisions with the last score, as in-process', async () => {
      const { call, documents } = build({ runKind: StrategyRunKind.FAST });
      await call('publish_version', {
        summary: 'Owner decided focus',
        changes: [{ sectionKey: 'focus', summary: 'Decided NGOs first' }],
      });
      expect(documents.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          score: 72,
          changeSummary: [
            { sectionKey: 'focus', summary: 'Decided NGOs first' },
          ],
        }),
      );
    });
  });

  it('report_progress writes a step and the run’s heartbeat', async () => {
    const { call, steps, runs } = build();
    const out = await call('report_progress', {
      step: 'research',
      message: 'Read the manual',
    });
    expect(out).toEqual({ ok: true });
    expect(validateResult('report_progress', out)).toEqual([]);
    expect(steps.insert.mock.calls[0][0]).toMatchObject({
      runId: RUN,
      name: 'progress:research',
      status: 'done',
    });
    expect(runs.update).toHaveBeenCalledWith(
      { id: RUN, status: StrategyRunStatus.RUNNING },
      { heartbeatAt: expect.any(Date) },
    );
  });
});

describe('rule 1: the data fence, behind the gateway', () => {
  it('no gateway or shared source-tool file names a denied table or column', () => {
    const files = [
      join(__dirname, '..', 'tools', 'strategy-gateway-tools.service.ts'),
      join(
        __dirname,
        '..',
        '..',
        'builder',
        'service',
        'code-tools.service.ts',
      ),
      join(__dirname, '..', '..', 'agent-gateway', 'agent-gateway.service.ts'),
      join(__dirname, '..', '..', 'agent-gateway', 'agent-gateway.types.ts'),
      join(
        __dirname,
        '..',
        '..',
        'agent-gateway',
        'agent-gateway-token.service.ts',
      ),
      join(
        __dirname,
        '..',
        '..',
        'agent-gateway',
        'agent-gateway.controller.ts',
      ),
    ];
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const denied of STRATEGY_DENIED_SOURCES) {
        const name = denied.includes('.') ? denied.split('.')[1] : denied;
        expect({
          file,
          denied,
          found: new RegExp(`\\b${name}\\b`).test(source),
        }).toEqual({
          file,
          denied,
          found: false,
        });
      }
    }
  });
});

describe('the fast-pass writes (chunk 15)', () => {
  const Q_SHOWN = 'cccccccc-0000-4000-8000-000000000001';
  const Q_OTHER = 'cccccccc-0000-4000-8000-000000000002';
  const fast = (answerIds: string[] = [A_NEW]) =>
    build({
      runKind: StrategyRunKind.FAST,
      checkpoint: { aiFast: { answerIds, questionIds: [Q_SHOWN] } },
    });

  it('applies the changes with the owner authority of this run’s answers only', async () => {
    const { call, saved } = fast();
    const out = await call('apply_answer_changes', {
      changes: [
        {
          op: 'add',
          sectionKey: 'focus',
          statement: 'Helplines first.',
          status: 'decided',
          confidence: 0.8,
          addSources: { answerIds: [A_OLD] }, // not in the batch: dropped
          reason: 'picked',
        },
        {
          op: 'add',
          sectionKey: 'focus',
          statement: 'Universities later.',
          status: 'decided',
          reason: 'picked',
        },
      ],
    });
    expect(validateResult('apply_answer_changes', out)).toEqual([]);
    expect(out).toMatchObject({ ok: true, blocked: 0 });
    expect(
      saved.map((e) => [e.statement, e.status, e.sources.answerIds]),
    ).toEqual([
      ['Helplines first.', 'decided', []],
      ['Universities later.', 'decided', [A_NEW]],
    ]);
  });

  it('refuses a run that is not a fast pass, or has no answers', async () => {
    const deep = build({ runKind: StrategyRunKind.DEEP });
    expect(await deep.call('apply_answer_changes', { changes: [] })).toEqual({
      refused: 'fast_only: only a fast pass may do this',
    });
    expect(
      await fast([]).call('apply_answer_changes', { changes: [] }),
    ).toEqual({
      refused: 'no_answers: this run has no owner answers to apply',
    });
  });

  it('retires only cards the run was shown', async () => {
    const { call, feed } = fast();
    const out = await call('supersede_questions', {
      items: [
        { questionId: Q_SHOWN, reason: 'ruled out' },
        { questionId: Q_OTHER, reason: 'not shown' },
      ],
    });
    expect(out).toEqual({ ok: true, superseded: 1 });
    expect(feed.supersede.mock.calls).toEqual([[[Q_SHOWN], 'ruled out']]);
  });

  it('benches at most two follow-ups', async () => {
    const { call, feed } = fast();
    const draft = {
      text: 'Which helpline size should we serve first?',
      why: 'Narrows the first buyer.',
      topic: 'focus',
      affects: ['focus'],
      format: 'single_choice',
      options: [
        { id: 'a', label: 'Small', consequence: 'x' },
        { id: 'b', label: 'Large', consequence: 'y' },
      ],
      origin: { kind: 'unknown' },
      impact: 0.5,
      ownerOnly: 0.9,
      readiness: 0.5,
      effort: 0.2,
    };
    const out = await call('add_followups', {
      drafts: [
        draft,
        { ...draft, text: 'Which helpline region first?' },
        draft,
      ],
    });
    expect(validateResult('add_followups', out)).toEqual([]);
    expect(out).toEqual({ ok: true, added: 2 });
    const ranked = feed.addToBench.mock.calls[0][0] as any[];
    expect(ranked.map((r) => r.draft.origin.kind)).toEqual([
      'not_sure_followup',
      'not_sure_followup',
    ]);
  });
});

describe('deep pass tools (chunk 16)', () => {
  it('serves each phase text from the in-process code, discovery from the run kind', async () => {
    const { call, passes } = build({ runKind: StrategyRunKind.DISCOVERY });
    const research = await call('strategy_context', { part: 'research' });
    expect(research).toMatchObject({ ok: true, questions: ['q'] });
    expect(passes.researchBrief).toHaveBeenCalledWith(true);
    expect(await call('strategy_context', { part: 'critic' })).toMatchObject({
      ok: true,
      user: 'critic text',
    });
    expect(await call('strategy_context', { part: 'nope' })).toMatchObject({
      ok: false,
    });
  });

  it('refuses the deep tools to a fast run', async () => {
    const { call } = build({ runKind: StrategyRunKind.FAST });
    await expect(
      call('strategy_context', { part: 'writer' }),
    ).resolves.toHaveProperty('refused');
  });

  it('applies a revision through the in-process code', async () => {
    const { call, passes } = build();
    const out = await call('apply_revision', {
      changes: [],
      commentIds: ['x'],
    });
    expect(out).toMatchObject({ ok: true, applied: 1 });
    expect(passes.applyRevision).toHaveBeenCalled();
  });

  it('renews a token with the deep tool set', async () => {
    const { call } = build();
    const out: any = await call('renew_token', {});
    expect(out.ok).toBe(true);
    expect(typeof out.token).toBe('string');
  });

  it('hands a code question to the shared service with a budget reserve', async () => {
    const { call, codeQuestions } = build();
    const out = await call('ask_code_question', {
      question: 'How does the fast pass pick follow-ups?',
      repos: ['ally-be'],
    });
    expect(out).toMatchObject({ ok: true, questionId: 'q1' });
    const arg = (codeQuestions.ask as jest.Mock).mock.calls[0][0];
    expect(arg).toMatchObject({
      agent: STRATEGY_GATEWAY_AGENT,
      repos: ['ally-be'],
    });
    expect(typeof arg.reserve).toBe('function');
  });
});

describe('drift and target tools (chunk 17)', () => {
  it('serves the drift texts from the in-process code, only to a drift run', async () => {
    const { call, passes } = build({ runKind: StrategyRunKind.DRIFT });
    const brief = await call('background_context', { part: 'drift_research' });
    expect(brief).toMatchObject({ ok: true, staleIds: [EV1] });
    expect(validateResult('background_context', brief)).toEqual([]);
    expect(
      await call('background_context', { part: 'drift_critic' }),
    ).toMatchObject({ ok: true, user: 'drift text' });
    expect(passes.driftCriticInput).toHaveBeenCalled();
    await expect(
      call('background_context', { part: 'sort_batch' }),
    ).resolves.toHaveProperty('refused');
  });

  it('records drift items and supersedes stale evidence through the in-process code', async () => {
    const { call, passes } = build({ runKind: StrategyRunKind.DRIFT });
    expect(
      await call('record_drift', {
        drift: [{ summary: 'Roadmap builds a non-goal', severity: 'high' }],
      }),
    ).toMatchObject({ ok: true, issues: 1 });
    expect(passes.addDriftIssues).toHaveBeenCalledWith(
      [{ summary: 'Roadmap builds a non-goal', severity: 'high' }],
      RUN,
    );
    expect(
      await call('supersede_stale_evidence', {
        evidenceIds: [EV1, 'not-a-uuid'],
      }),
    ).toMatchObject({ ok: true, superseded: 1 });
    expect(passes.supersedeStaleEvidence).toHaveBeenCalledWith([EV1]);
  });

  it('refuses the drift writes to a deep pass', async () => {
    const { call } = build({ runKind: StrategyRunKind.DEEP });
    await expect(call('record_drift', { drift: [] })).resolves.toHaveProperty(
      'refused',
    );
  });

  it('sorts a batch by its ids and saves the focus, only in a sort run', async () => {
    const { call, targets } = build({ runKind: StrategyRunKind.TARGETS_SORT });
    expect(
      await call('background_context', { part: 'sort_batch' }),
    ).toMatchObject({ ok: true, orgIds: [ORG1, ORG2], user: 'sort text' });
    const orgs = [{ index: 0, orgType: 'ngo' }];
    expect(
      await call('save_target_tags', { orgIds: [ORG1, ORG2], orgs }),
    ).toMatchObject({ ok: true, saved: 2 });
    expect(targets.saveSortTags).toHaveBeenCalledWith([ORG1, ORG2], { orgs });
    expect(
      await call('save_target_tags', { orgIds: [ORG1, OTHER_RUN], orgs }),
    ).toMatchObject({ ok: false });
    expect(
      await call('save_target_focus', { focus: { orgType: 'ngo' } }),
    ).toMatchObject({ ok: true, saved: true });
    await expect(
      call('save_target_fit', { orgId: ORG1, fit: null }),
    ).resolves.toHaveProperty('refused');
  });

  it('saves a fit only for a researchable organisation in a research run', async () => {
    const { call, targets } = build({
      runKind: StrategyRunKind.TARGETS_RESEARCH,
    });
    expect(
      await call('background_context', { part: 'research_next', skip: [ORG2] }),
    ).toMatchObject({ ok: true, orgId: ORG1 });
    expect(targets.nextResearchOrg).toHaveBeenCalledWith([ORG2]);
    expect(
      await call('save_target_fit', {
        orgId: ORG1,
        fit: { found: true, fitScore: 70, note: 'Trains counsellors.' },
      }),
    ).toMatchObject({ ok: true, status: 'done' });
    expect(
      await call('save_target_fit', { orgId: ORG1, fit: null }),
    ).toMatchObject({ ok: true, status: 'failed' });
    expect(
      await call('save_target_fit', { orgId: ORG2, fit: null }),
    ).toMatchObject({ ok: false });
  });

  it('renews a token with the tools of the run kind', async () => {
    const { call, tokens } = build({
      runKind: StrategyRunKind.TARGETS_RESEARCH,
    });
    const out: any = await call('renew_token', {});
    expect(out.ok).toBe(true);
    const claims: any = tokens.verify(`Bearer ${out.token}`);
    expect(new Set(claims.tools)).toEqual(
      new Set(strategyAiToolsFor(StrategyRunKind.TARGETS_RESEARCH)),
    );
    expect(claims.tools).not.toContain('target_orgs');
    const fast = build({ runKind: StrategyRunKind.FAST });
    await expect(fast.call('renew_token', {})).resolves.toHaveProperty(
      'refused',
    );
  });

  it('gives target runs no read tool: organisation data only in the rendered text', () => {
    for (const kind of [
      StrategyRunKind.TARGETS_SORT,
      StrategyRunKind.TARGETS_RESEARCH,
    ]) {
      const tools = strategyAiToolsFor(kind)!;
      expect(
        tools.filter((t) =>
          (STRATEGY_GATEWAY_READ_TOOLS as readonly string[]).includes(t),
        ),
      ).toEqual([]);
    }
  });
});

describe('keepOrder', () => {
  it('keeps the caller order and drops near-duplicates', () => {
    const d = (text: string) => ({ text }) as any;
    const out = keepOrder(
      [
        d('What is our main market?'),
        d('What is our main market'),
        d('Who pays?'),
      ],
      ['Who pays?'],
    );
    expect(out.map((k) => k.draft.text)).toEqual(['What is our main market?']);
  });
});
