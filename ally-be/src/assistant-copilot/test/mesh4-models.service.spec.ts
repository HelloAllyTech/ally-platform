import { CopilotModelsService } from '../models/copilot-models.service';
import {
  perMonth,
  MONTH_BASIS_MIN_REPLIES,
} from 'src/billing/service/wallet.service';

const PRICES: Record<string, number> = {
  'openai/gpt-6-luna': 3_600,
  'openai/gpt-5.4-mini': 400,
};

/** The one cost function, as WalletService answers it. */
const wallet = {
  repliesLastDays: jest.fn(async () => 300),
  costEstimate: jest.fn(
    async (
      model: string | null,
      _bot: string,
      o: { replies?: number } = {},
    ) => {
      const perReplyMicros = model ? (PRICES[model] ?? null) : null;
      const replies = o.replies ?? 300;
      return {
        perReplyMicros,
        perMonthMicros: perMonth(perReplyMicros, replies),
        basis: {
          replies,
          days: 30,
          enough: replies >= MONTH_BASIS_MIN_REPLIES,
        },
        pricedOn: '2026-12-17',
      };
    },
  ),
  botUsage: jest.fn(async () => ({
    periodStart: '2026-12-01',
    totalMicros: 9_000,
    byGroup: [
      { group: 'answering', micros: 7_000 },
      { group: 'translation', micros: 2_000 },
    ],
  })),
};

function view(routerOn: boolean) {
  return {
    enabled: true,
    readOnly: true,
    parts: [
      {
        ref: 'knowledge',
        screenPart: 'knowledge',
        effective: { model: 'openai/gpt-6-luna', source: 'ally' },
        pickReason: routerOn ? null : 'router_off',
      },
      {
        ref: 'bot',
        screenPart: 'instructions',
        effective: { model: 'openai/gpt-6-luna', source: 'ally' },
        pickReason: routerOn ? null : 'router_off',
      },
    ],
    models: Object.keys(PRICES).map((model) => ({
      model,
      costPerReplyMicros: PRICES[model],
      available: routerOn,
      reason: routerOn ? null : 'router_off',
    })),
  };
}

function setup(
  opts: { routerOn?: boolean; chats?: number; replies?: string[] } = {},
) {
  const queries: string[] = [];
  const dataSource = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes('FROM collections') || sql.includes('c.settings'))
        return [{ settings: {}, lists: [] }];
      if (sql.includes('created_by')) return [{ created_by: 1 }];
      if (sql.includes('model_choice')) return [{ model_choice: null }];
      if (sql.includes('SELECT recipe FROM chatbots')) return [{ recipe: {} }];
      if (sql.includes('FROM model_calls') && sql.includes('run_id'))
        return [{ micros: '2500' }];
      if (sql.includes('model_bench_runs')) return [];
      if (sql.includes('information_schema')) return [];
      return [];
    }),
  };
  const replies = [...(opts.replies ?? ['Open 9 to 6, Asha.', 'Open 9 to 6.'])];
  const chatbots = {
    test: jest.fn(async () => ({
      reply: replies.shift() ?? 'Open 9 to 6.',
      runId: `run-${Math.random()}`,
    })),
  };
  const judges = {
    judgePair: jest.fn(async () => ({ verdict: 'better', reason: null })),
  };
  const kept: any[] = [];
  const messages = {
    findOne: jest.fn(async () => ({ id: 'm2', metadata: {} })),
    checkpointMessage: jest.fn(async (_id: string, patch: any) =>
      kept.push(patch),
    ),
  };
  const service = new CopilotModelsService(
    dataSource as never,
    wallet as never,
    { view: jest.fn(async () => view(!!opts.routerOn)) } as never,
    {
      forChatbot: jest.fn(async () => ({
        live: false,
        draft: { draftConfig: {} },
      })),
    } as never,
    chatbots as never,
    judges as never,
    messages as never,
    { ensure: jest.fn(async () => ({ id: 's1' })) } as never,
    {} as never,
    { routing: jest.fn(async () => ({ table: new Map() })) } as never,
  );
  service.sampler = {
    sampleCount: jest.fn(async () => opts.chats ?? 2),
    sampleMessages: jest.fn(async () =>
      [...Array(opts.chats ?? 2)].map((_, i) => ({
        id: `msg-${i}`,
        text: 'When are you open? [phone]',
        history: [],
      })),
    ),
  } as never;
  // Ally's model for a job with no table: the router table's default.
  (service as any).modelUnder = jest.fn(
    async (_bot: string, ref: string, recipe: any) =>
      recipe.parts?.[ref]?.model ?? 'openai/gpt-6-luna',
  );
  return { service, chatbots, judges, kept, dataSource, queries };
}

const knowledge = {
  ref: 'knowledge',
  screenPart: 'knowledge',
  screen: 'knowledge',
  label: null,
  hasModel: true,
} as never;

describe('CopilotModelsService (MESH4)', () => {
  it('preview: every figure is the one cost function’s', async () => {
    const { service } = setup();
    const card = await service.preview(
      'bot',
      knowledge,
      { model: 'openai/gpt-5.4-mini' },
      'm2',
    );
    expect(card.before.cost.perReplyMicros).toBe(3_600);
    expect(card.after.cost.perReplyMicros).toBe(400);
    expect(card.after.cost.perMonthMicros).toBe(400 * 300);
    expect(card.after.cost.basis).toEqual({
      replies: 300,
      days: 30,
      enough: true,
    });
    expect(card.after.cost.pricedOn).toBe('2026-12-17');
  });

  it('per month: too few replies gives no number', () => {
    expect(perMonth(400, MONTH_BASIS_MIN_REPLIES - 1)).toBeNull();
    expect(perMonth(null, 500)).toBeNull();
    expect(perMonth(400, MONTH_BASIS_MIN_REPLIES)).toBe(
      400 * MONTH_BASIS_MIN_REPLIES,
    );
  });

  it('refuses a model test with the server’s reason while the router is off, before running', async () => {
    const t = setup({ routerOn: false });
    const card = await t.service.planTest(
      'bot',
      knowledge,
      { kind: 'test', a: {}, b: { model: 'openai/gpt-5.4-mini' } },
      undefined,
      'm2',
    );
    expect(card.test.status).toBe('refused');
    expect(card.test.reason).toBe('router_off');
    expect(t.chatbots.test).not.toHaveBeenCalled();
  });

  it('runs the same model test with the router on (no MESH4 change)', async () => {
    const t = setup({ routerOn: true });
    const card = await t.service.planTest(
      'bot',
      knowledge,
      { kind: 'test', a: {}, b: { model: 'openai/gpt-5.4-mini' } },
      undefined,
      'm2',
    );
    expect(card.test.status).toBe('needs_confirm');
    // 2 chats × (A + B + the judge priced as one more A).
    expect(card.test.plan).toEqual({
      chats: 2,
      costMicros: 2 * (2 * 3_600 + 400),
      gate: 'run',
    });
  });

  it('tests a limit change on the direct path, router off', async () => {
    const t = setup({ routerOn: false });
    const card = await t.service.planTest(
      'bot',
      knowledge,
      { kind: 'test', a: {}, b: { steps: 2 } },
      undefined,
      'm2',
    );
    expect(card.test.status).toBe('needs_confirm');
    expect(card.b.limits).toEqual({ steps: 2 });
  });

  it('says there are no past chats instead of a fake count', async () => {
    const t = setup({ chats: 0 });
    const card = await t.service.planTest(
      'bot',
      knowledge,
      { kind: 'test', a: {}, b: { steps: 2 } },
      undefined,
      'm2',
    );
    expect(card.test.status).toBe('no_chats');
    expect(card.test.plan.chats).toBe(0);
  });

  it('a run sends nothing and writes nothing: Try it’s read-only path, preview ids, masked rows', async () => {
    const t = setup({
      replies: ['Call Asha on 98200 12345.', 'Call us.', 'A', 'A'],
    });
    const card = await t.service.planTest(
      'bot',
      knowledge,
      { kind: 'test', a: {}, b: { steps: 2 } },
      undefined,
      'm2',
    );
    await t.service.run(card, 2);
    expect(t.chatbots.test).toHaveBeenCalledTimes(4);
    for (const call of t.chatbots.test.mock.calls as any[]) {
      expect(call[1].conversationId).toMatch(/^preview-/);
      expect(call[2]).toBeUndefined(); // no live channel
      expect(call[3]).toMatchObject({ readOnly: true });
    }
    // Only reads touched the database (the card is kept on the transcript row).
    expect(t.queries.every((q) => /^\s*SELECT/i.test(q))).toBe(true);
    expect(JSON.stringify(card.test.rows)).not.toContain('98200 12345');
    expect(card.test.counts).toMatchObject({ better: 1, same: 1 });
    expect(card.test.verdict).toBe('better');
    expect(card.test.spentMicros).toBe(2_500);
    expect(card.test.status).toBe('done');
    expect(t.kept).toHaveLength(1);
  });

  it('costs: the usage report’s figures, grouped while the call log has no part', async () => {
    const t = setup();
    const card = await t.service.costs('bot', null, 'm2');
    expect(card.totalMicros).toBe(9_000);
    expect(card.byPart).toBeNull();
    expect(card.byGroup).toEqual(
      wallet.botUsage.mock.results[0]
        ? (await wallet.botUsage.mock.results[0].value).byGroup
        : [],
    );
    expect(card.periodStart).toBe('2026-12-01');
  });

  it('withChange touches one part only and a null model drops the part’s own model', () => {
    const recipe = {
      v: 1 as const,
      parts: {
        knowledge: { model: 'openai/gpt-6-luna', steps: 3 },
        bot: { steps: 2 },
      },
    };
    expect(
      CopilotModelsService.withChange(recipe, 'knowledge', { model: null })
        .parts,
    ).toEqual({
      knowledge: { steps: 3 },
      bot: { steps: 2 },
    });
  });
});
