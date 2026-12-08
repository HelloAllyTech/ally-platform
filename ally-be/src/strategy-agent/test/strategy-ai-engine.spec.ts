import axios from 'axios';
import {
  StrategyAnswerKind,
  StrategyRunKind,
  StrategyRunStatus,
} from '../enum/strategy-agent.enum';
import {
  STRATEGY_AI_FAST_TOOLS,
  StrategyAiEngineService,
} from '../service/strategy-ai-engine.service';
import { StrategyAgentSettingsService } from '../service/strategy-agent-settings.service';
import {
  StrategyBudgetStop,
  StrategyRunInterrupted,
  StrategyRunService,
} from '../service/strategy-run.service';
import { StrategyRunLedger } from '../util/strategy-ledger';

jest.mock('axios');
const post = axios.post as jest.Mock;

/** Port chunk 15: the engine switch, its interrupt path and the `ai` fast-pass handler. */
function runService(engines: Record<string, string> = {}) {
  const rows = new Map<string, any>();
  const runs = {
    update: jest.fn(async (where: any, patch: any) => {
      const row = rows.get(where.id);
      if (!row || (where.status && row.status !== where.status))
        return { affected: 0 };
      Object.assign(row, patch);
      return { affected: 1 };
    }),
    findOne: jest.fn(async ({ where }: any) => ({ ...rows.get(where.id) })),
  };
  const steps = {
    create: (v: any) => v,
    save: jest.fn(async (v: any) => ({ id: 's1', ...v })),
    update: jest.fn(async () => undefined),
  };
  const budget = {
    admit: jest.fn(async () => ({ allowed: true, capUsd: 1, level: 'normal' })),
  };
  const settings = {
    engineFor: jest.fn(async (kind: string) =>
      engines[kind] === 'ai' ? 'ai' : 'be',
    ),
  };
  const service = new StrategyRunService(
    {} as any,
    runs as any,
    steps as any,
    budget as any,
    settings as any,
    { emit: jest.fn() } as any,
  );
  const add = (id: string, extra: Record<string, unknown> = {}) => {
    const row = {
      id,
      kind: StrategyRunKind.FAST,
      status: StrategyRunStatus.PENDING,
      spentUsd: '0',
      externalSpentUsd: '0',
      checkpoint: {},
      ...extra,
    };
    rows.set(id, row);
    return row as any;
  };
  return { service, rows, add, settings };
}

describe('strategy engine switch', () => {
  it('runs on be unless settings move the kind to ai', async () => {
    const be = jest.fn(async () => undefined);
    const ai = jest.fn(async () => undefined);
    const off = runService();
    off.service.register(StrategyRunKind.FAST, be);
    off.service.registerAi(StrategyRunKind.FAST, ai);
    await off.service.execute(off.add('r1'));
    expect(be).toHaveBeenCalledTimes(1);
    expect(ai).not.toHaveBeenCalled();
    expect(off.rows.get('r1').checkpoint.engine).toBeUndefined();

    const on = runService({ fast: 'ai' });
    on.service.register(StrategyRunKind.FAST, be);
    on.service.registerAi(StrategyRunKind.FAST, ai);
    await on.service.execute(on.add('r2'));
    expect(ai).toHaveBeenCalledTimes(1);
    expect(on.rows.get('r2').checkpoint.engine).toBe('ai');
    expect(on.rows.get('r2').status).toBe(StrategyRunStatus.DONE);
  });

  it('keeps a resumed run on the engine it started on', async () => {
    const be = jest.fn(async () => undefined);
    const ai = jest.fn(async () => undefined);
    // Flipped to ai while a be run was in flight: it stays on be (it never gets a token).
    const t = runService({ fast: 'ai' });
    t.service.register(StrategyRunKind.FAST, be);
    t.service.registerAi(StrategyRunKind.FAST, ai);
    await t.service.execute(t.add('r1', { checkpoint: { engine: 'be' } }));
    expect(be).toHaveBeenCalledTimes(1);
    // Flipped back to be while an ai run was in flight: it stays on ai.
    const u = runService();
    u.service.register(StrategyRunKind.FAST, be);
    u.service.registerAi(StrategyRunKind.FAST, ai);
    await u.service.execute(u.add('r2', { checkpoint: { engine: 'ai' } }));
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it('leaves an interrupted run running for the reaper', async () => {
    const t = runService({ fast: 'ai' });
    t.service.registerAi(StrategyRunKind.FAST, async () => {
      throw new StrategyRunInterrupted('ally-ai unreachable');
    });
    await t.service.execute(t.add('r1'));
    expect(t.rows.get('r1').status).toBe(StrategyRunStatus.RUNNING);
    expect(t.rows.get('r1').finishedAt).toBeUndefined();
  });
});

describe('settings: engines', () => {
  function settingsWith(row: any) {
    const repo = {
      findOne: jest.fn(async () => row),
      save: jest.fn(async (v: any) => v),
      create: (v: any) => v,
    };
    return new StrategyAgentSettingsService(repo as any);
  }

  it('moves only kinds with an ai handler, and be clears the entry', async () => {
    const row: any = { id: 1, engines: {}, models: {} };
    const s = settingsWith(row);
    await s.update({ engines: { fast: 'ai' } } as any, 1).catch(() => s);
    expect(row.engines).toEqual({ fast: 'ai' });
    expect(await s.engineFor('fast')).toBe('ai');
    expect(await s.engineFor('deep')).toBe('be');
    await expect(
      s.update({ engines: { lessons: 'ai' } } as any, 1),
    ).rejects.toThrow(/can't use the ai engine/);
    await s.update({ engines: { fast: 'be' } } as any, 1).catch(() => s);
    expect(row.engines).toEqual({});
  });
});

describe('the ai fast pass', () => {
  const answers = [
    { id: 'a1', kind: StrategyAnswerKind.ANSWER, snapshot: {} },
    { id: 'a2', kind: StrategyAnswerKind.SKIP, snapshot: {} },
  ];

  function build() {
    const checkpoint = jest.fn(async () => undefined);
    const passes = {
      interpreterInput: jest.fn(async () => 'RENDERED'),
      finishAnswers: jest.fn(async () => undefined),
    };
    const tokens = {
      sign: jest.fn(() => 'TOKEN'),
      gatewayUrl: () =>
        'https://api.example.test/api/v1/internal/agent-gateway',
    };
    const service = new StrategyAiEngineService(
      { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
      tokens as any,
      { get: async () => ({ models: {}, recheckDays: 90 }) } as any,
      {
        unprocessedAnswers: async () => answers,
        live: async () => [{ id: 'q1', status: 'live', text: 'Q' }],
        bench: async () => [],
      } as any,
      { snapshot: async () => ({}) } as any,
      {
        resolveTarget: async () => ({
          provider: 'openai',
          model: 'gpt-4.1-mini',
          fallback: { provider: 'google', model: 'gemini-2.5-flash' },
        }),
        loadPrompt: async () => 'SYSTEM',
      } as any,
      passes as any,
      { definitions: () => [] } as any,
      { emit: jest.fn() } as any,
      { find: async () => answers } as any,
    );
    const ledger = new StrategyRunLedger(0.5);
    const ctx: any = {
      run: { id: 'run-1', checkpoint: {} },
      ledger,
      level: 'normal',
      step: async (_n: string, fn: any) => fn(() => undefined),
      checkpoint,
    };
    return { service, ctx, passes, tokens, checkpoint, ledger };
  }

  beforeEach(() => post.mockReset());

  it('sends the rendered input with a fast-only token, books the cost and finishes', async () => {
    const t = build();
    post.mockResolvedValue({
      data: {
        status: 'finished',
        steps: [],
        refusals: [],
        estimated_cost_usd: 0.012,
      },
    });
    await t.service.fastPass(t.ctx);
    expect(t.checkpoint).toHaveBeenCalledWith({
      engine: 'ai',
      aiFast: {
        answerIds: ['a1'],
        allAnswerIds: ['a1', 'a2'],
        questionIds: ['q1'],
      },
    });
    expect(t.tokens.sign).toHaveBeenCalledWith({
      agent: 'strategy_agent',
      runId: 'run-1',
      tools: STRATEGY_AI_FAST_TOOLS,
    });
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toBe('http://ai/api/v1/strategy-agent/runs');
    expect(opts.headers['x-api-key']).toBe('k');
    expect(body.fast).toEqual({
      user: 'RENDERED',
      answer_ids: ['a1'],
      question_ids: ['q1'],
    });
    expect(body.roles.interpreter).toMatchObject({
      system: 'SYSTEM',
      model: 'gpt-4.1-mini',
      backup_model: 'gemini-2.5-flash',
    });
    expect(body.cap_usd).toBe(0.5);
    expect(t.ledger.modelSpent).toBe(0.012);
    expect(t.passes.finishAnswers).toHaveBeenCalledWith(answers, 90);
  });

  it('maps budget_spent to a budget stop and failed to an error, finishing nothing', async () => {
    const t = build();
    post.mockResolvedValueOnce({
      data: { status: 'budget_spent', estimated_cost_usd: 0 },
    });
    await expect(t.service.fastPass(t.ctx)).rejects.toBeInstanceOf(
      StrategyBudgetStop,
    );
    post.mockResolvedValueOnce({ data: { status: 'failed', error: 'boom' } });
    await expect(t.service.fastPass(t.ctx)).rejects.toThrow(/boom/);
    expect(t.passes.finishAnswers).not.toHaveBeenCalled();
  });

  it('interrupts on a transport failure, and a resumed run reuses its batch', async () => {
    const t = build();
    post.mockRejectedValueOnce(Object.assign(new Error('ECONNREFUSED'), {}));
    await expect(t.service.fastPass(t.ctx)).rejects.toBeInstanceOf(
      StrategyRunInterrupted,
    );
    post.mockRejectedValueOnce({ response: { status: 503 } });
    await expect(t.service.fastPass(t.ctx)).rejects.toBeInstanceOf(
      StrategyRunInterrupted,
    );
    post.mockRejectedValueOnce({ response: { status: 422 } });
    await expect(t.service.fastPass(t.ctx)).rejects.not.toBeInstanceOf(
      StrategyRunInterrupted,
    );

    t.checkpoint.mockClear();
    t.ctx.run.checkpoint = {
      engine: 'ai',
      aiFast: {
        answerIds: ['a1'],
        allAnswerIds: ['a1', 'a2'],
        questionIds: ['q1'],
      },
    };
    post.mockResolvedValueOnce({
      data: { status: 'finished', estimated_cost_usd: 0, resumed: true },
    });
    await t.service.fastPass(t.ctx);
    expect(t.checkpoint).not.toHaveBeenCalled();
    expect(post.mock.calls[post.mock.calls.length - 1][1].run_id).toBe('run-1');
    expect(t.passes.finishAnswers).toHaveBeenCalledWith(answers, 90);
  });
});

describe('the ai deep pass (chunk 16)', () => {
  function build(checkpoint: Record<string, unknown> = {}) {
    const saved: any[] = [];
    const settingsPatch = jest.fn(async () => undefined);
    const passes = { postponeAskedRechecks: jest.fn(async () => undefined) };
    const feed = { refill: jest.fn(async () => undefined) };
    const tokens = {
      sign: jest.fn(() => 'TOKEN'),
      gatewayUrl: () =>
        'https://api.example.test/api/v1/internal/agent-gateway',
    };
    const resolveTarget = jest.fn(async (input: any) =>
      input.role === 'critic'
        ? { provider: 'google', model: 'gemini-2.5-flash' }
        : { provider: 'openai', model: 'gpt-4.1-mini' },
    );
    const service = new StrategyAiEngineService(
      { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
      tokens as any,
      {
        get: async () => ({ models: {}, recheckDays: 90 }),
        patchInternal: settingsPatch,
      } as any,
      feed as any,
      { snapshot: async () => ({}) } as any,
      {
        resolveTarget,
        webResearchTarget: () => null,
        loadPrompt: async (code: string) => `SYSTEM:${code}`,
      } as any,
      passes as any,
      {
        definitions: () => [
          { name: 'manual_search', description: 'd', input_schema: {} },
        ],
      } as any,
      { emit: jest.fn() } as any,
      { find: async () => [] } as any,
    );
    const ledger = new StrategyRunLedger(0.6);
    const ctx: any = {
      run: { id: 'run-9', checkpoint },
      ledger,
      level: 'normal',
      step: async (_n: string, fn: any) => fn(() => undefined),
      checkpoint: jest.fn(async (v: any) => saved.push(v)),
    };
    return {
      service,
      ctx,
      passes,
      feed,
      tokens,
      settingsPatch,
      resolveTarget,
      saved,
      ledger,
    };
  }

  beforeEach(() => post.mockReset());

  it('sends roles with the critic on another provider and a deep token, then refills', async () => {
    const t = build();
    post.mockResolvedValue({
      data: {
        status: 'finished',
        steps: [],
        refusals: [],
        estimated_cost_usd: 0.2,
      },
    });
    await t.service.deepPass(t.ctx, { discovery: false });
    expect(t.settingsPatch).toHaveBeenCalledWith({ answersSinceDeepPass: 0 });
    expect(t.saved[0]).toEqual({ engine: 'ai', aiDeep: { cheaper: false } });
    const critic = t.resolveTarget.mock.calls.find(
      (c: any) => c[0].role === 'critic',
    )![0];
    expect(critic.avoidProvider).toBe('openai');
    const [, body, opts] = post.mock.calls[0];
    expect(body.kind).toBe('deep');
    expect(Object.keys(body.roles).sort()).toEqual([
      'critic',
      'researcher',
      'selector',
      'writer',
    ]);
    expect(body.roles.writer.system).toBe('SYSTEM:strategy_agent_writer');
    expect(body.deep.research_tools[0].name).toBe('manual_search');
    expect(opts.timeout).toBeGreaterThan(15 * 60 * 1000);
    expect((t.tokens.sign.mock.calls as any)[0][0].tools).toEqual(
      expect.arrayContaining([
        'strategy_context',
        'apply_revision',
        'record_review',
        'renew_token',
        'ask_code_question',
      ]),
    );
    expect(t.ledger.modelSpent).toBe(0.2);
    expect(t.feed.refill).toHaveBeenCalled();
    expect(t.passes.postponeAskedRechecks).toHaveBeenCalledWith('run-9');
  });

  it('marks discovery done only on discovery, and never when the run failed', async () => {
    const t = build();
    post.mockResolvedValueOnce({ data: { status: 'failed', error: 'boom' } });
    await expect(
      t.service.deepPass(t.ctx, { discovery: true }),
    ).rejects.toThrow(/boom/);
    expect(t.settingsPatch).not.toHaveBeenCalled();
    post.mockResolvedValueOnce({
      data: { status: 'finished', steps: [], estimated_cost_usd: 0 },
    });
    await t.service.deepPass(t.ctx, { discovery: true });
    expect(post.mock.calls[1][1].kind).toBe('discovery');
    expect(t.settingsPatch).toHaveBeenCalledWith(
      expect.objectContaining({ discoveryCompletedAt: expect.any(Date) }),
    );
  });

  it('a resumed run keeps its model tier and does not reset the counter again', async () => {
    const t = build({ aiDeep: { cheaper: true } });
    post.mockResolvedValue({
      data: { status: 'budget_spent', estimated_cost_usd: 0 },
    });
    await expect(
      t.service.deepPass(t.ctx, { discovery: false }),
    ).rejects.toBeInstanceOf(StrategyBudgetStop);
    expect(t.settingsPatch).not.toHaveBeenCalled();
    expect(t.resolveTarget.mock.calls[0][0].cheaper).toBe(true);
    expect(t.feed.refill).not.toHaveBeenCalled();
  });
});

describe('the ai drift check and target runs (chunk 17)', () => {
  function build(
    settings: Record<string, unknown> = {},
    web: { provider: string; model: string } | null = {
      provider: 'anthropic',
      model: 'claude-haiku-4-5',
    },
  ) {
    const saved: any[] = [];
    const events = { emit: jest.fn() };
    const tokens = {
      sign: jest.fn(() => 'TOKEN'),
      gatewayUrl: () =>
        'https://api.example.test/api/v1/internal/agent-gateway',
    };
    const resolveTarget = jest.fn(async (input: any) => ({
      provider: 'openai',
      model: `model-for-${input.role}`,
    }));
    const service = new StrategyAiEngineService(
      { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
      tokens as any,
      {
        get: async () => ({ models: {}, recheckDays: 90, ...settings }),
        patchInternal: jest.fn(),
      } as any,
      {} as any,
      { snapshot: async () => ({}) } as any,
      {
        resolveTarget,
        webResearchTarget: () => web,
        loadPrompt: async (code: string) => `SYSTEM:${code}`,
      } as any,
      {} as any,
      {
        definitions: () => [
          { name: 'manual_search', description: 'd', input_schema: {} },
        ],
      } as any,
      events as any,
      { find: async () => [] } as any,
    );
    const ledger = new StrategyRunLedger(0.4);
    const ctx: any = {
      run: { id: 'run-17', checkpoint: null },
      ledger,
      level: 'normal',
      step: async (_n: string, fn: any) => fn(() => undefined),
      checkpoint: jest.fn(async (v: any) => saved.push(v)),
    };
    return { service, ctx, tokens, resolveTarget, saved, events, ledger };
  }

  const finished = (steps: unknown[] = [], cost = 0.05) => ({
    data: {
      status: 'finished',
      steps,
      refusals: [],
      estimated_cost_usd: cost,
    },
  });

  beforeEach(() => post.mockReset());

  it('drift: researcher and the drift checker, drift tools, the background endpoint', async () => {
    const t = build();
    post.mockResolvedValue(finished());
    await t.service.drift(t.ctx);
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toBe('http://ai/api/v1/strategy-agent/background-runs');
    expect(body.kind).toBe('drift');
    expect(Object.keys(body.roles).sort()).toEqual(['drift', 'researcher']);
    expect(body.roles.drift).toMatchObject({
      prompt_code: 'strategy_agent_drift',
      schema_name: 'submit_drift',
      model: 'model-for-critic',
    });
    expect(body.drift.research_tools[0].name).toBe('manual_search');
    expect(opts.timeout).toBeGreaterThan(15 * 60 * 1000);
    expect((t.tokens.sign.mock.calls as any)[0][0].tools).toEqual(
      expect.arrayContaining([
        'background_context',
        'record_drift',
        'supersede_stale_evidence',
        'add_evidence',
        'renew_token',
      ]),
    );
    expect(t.saved[0]).toEqual({ engine: 'ai' });
    expect(t.ledger.modelSpent).toBe(0.05);
  });

  it('drift: a budget stop and a failure end the run as in-process', async () => {
    const t = build();
    post.mockResolvedValueOnce({
      data: { status: 'budget_spent', estimated_cost_usd: 0 },
    });
    await expect(t.service.drift(t.ctx)).rejects.toBeInstanceOf(
      StrategyBudgetStop,
    );
    post.mockResolvedValueOnce({ data: { status: 'failed', error: 'boom' } });
    await expect(t.service.drift(t.ctx)).rejects.toThrow(/boom/);
  });

  it('targets_sort: a cheap sorter and the focus writer, no read tools, tagged count kept', async () => {
    const t = build();
    post.mockResolvedValue(
      finished([
        { name: 'sort 1', status: 'done', log: [{ tagged: 50 }] },
        { name: 'sort 2', status: 'done', log: [{ tagged: 7 }] },
        { name: 'focus', status: 'done', log: [{ saved: true }] },
      ]),
    );
    await t.service.targetsSort(t.ctx);
    const [, body] = post.mock.calls[0];
    expect(body.kind).toBe('targets_sort');
    expect(Object.keys(body.roles).sort()).toEqual(['focus', 'sorter']);
    expect(body.roles.sorter.schema_name).toBe('submit_tags');
    expect(body.roles.focus.schema_name).toBe('submit_focus');
    const sorterCall = t.resolveTarget.mock.calls.find(
      (c: any) => c[0].promptCode === 'strategy_agent_target_sorter',
    )![0];
    expect(sorterCall.cheaper).toBe(true);
    const tools = (t.tokens.sign.mock.calls as any)[0][0].tools as string[];
    expect(tools).toContain('save_target_tags');
    expect(tools).not.toContain('target_orgs');
    expect(t.saved).toContainEqual({ tagged: 57 });
    expect(t.events.emit).toHaveBeenCalledWith({ type: 'state.updated' });
  });

  it('targets_research: the web researcher on the run cap, skipped with no focus or no web model', async () => {
    const t = build({ targetFocus: { orgType: 'counselling' } });
    post.mockResolvedValue(finished());
    await t.service.targetsResearch(t.ctx);
    const [, body] = post.mock.calls[0];
    expect(body.kind).toBe('targets_research');
    expect(body.roles.web_researcher).toMatchObject({
      schema_name: 'submit_fit',
      model: 'claude-haiku-4-5',
    });
    expect(body.targets).toMatchObject({
      research_per_run: 25,
      web_searches: 3,
    });
    expect(body.cap_usd).toBe(0.4);

    const noFocus = build({});
    await noFocus.service.targetsResearch(noFocus.ctx);
    expect(noFocus.saved).toEqual([{ skipped: 'no focus' }]);
    const noWeb = build({ targetFocus: { orgType: 'counselling' } }, null);
    await noWeb.service.targetsResearch(noWeb.ctx);
    expect(noWeb.saved).toEqual([{ skipped: 'no web search' }]);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
