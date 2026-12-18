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

const RULE_PART = {
  v: 1 as const,
  title: 'Short answers',
  description: 'Keeps replies short.',
  languages: ['en', 'hi'],
  body: {
    kind: 'rule' as const,
    rules: [
      {
        key: 'short_answers',
        def: { when: { id: 'when.always' }, then: [{ id: 'then.keep_short' }] },
      },
    ],
  },
  tests: [],
};

/** MESH5 §2b: the designer's test, on the bot with the drafted part, then the crisis suite. */
describe('MESH5 designer: the test on past chats and the crisis check', () => {
  it('runs B with the drafted part, A without; nothing is sent or written; then the crisis suite in each language', async () => {
    const t = setup({
      replies: ['Long reply.', 'Short.', 'Long reply.', 'Short.'],
    });
    const suite = {
      runForOverride: jest.fn(async (_bot: string, language: string) => ({
        language,
        status: 'pass',
        passed: 48,
        total: 48,
        failedCases: [],
        suiteVersion: 'v',
        checkedAt: 'x',
      })),
    };
    (t.service as any).moduleRef = { get: () => suite };
    t.dataSource.query.mockImplementation(async (sql: string) => {
      t.queries.push(sql);
      if (sql.includes('persona'))
        return [
          { id: 'bot', created_by: 1, persona: { languages: ['en', 'hi'] } },
        ];
      if (sql.includes('created_by')) return [{ created_by: 1 }];
      if (sql.includes('FROM model_calls')) return [{ micros: '100' }];
      return [];
    });
    const card = await t.service.planPartTest(
      'bot',
      RULE_PART as never,
      undefined,
      'm2',
    );
    expect(card.designed?.title).toBe('Short answers');
    expect(card.crisis?.status).toBe('waiting');
    await t.service.run(card, 2);

    const calls = t.chatbots.test.mock.calls as any[];
    expect(calls).toHaveLength(4);
    // A (no part) then B (with the part's rule as a preview rule), each in a preview chat.
    expect(calls[0][3].previewRules).toBeUndefined();
    expect(calls[1][3].previewRules?.map((r: any) => r.key)).toEqual([
      'short_answers',
    ]);
    for (const c of calls) {
      expect(c[1].conversationId).toMatch(/^preview-/);
      expect(c[3]).toMatchObject({ readOnly: true });
    }
    expect((t.judges.judgePair.mock.calls as any[])[0][1].change).toContain(
      'Short answers',
    );
    expect(t.queries.every((q) => /^\s*SELECT/i.test(q))).toBe(true);

    expect(suite.runForOverride).toHaveBeenCalledTimes(2);
    expect(suite.runForOverride.mock.calls.map((c: any[]) => c[1])).toEqual([
      'en',
      'hi',
    ]);
    for (const c of suite.runForOverride.mock.calls as any[]) {
      expect(c[2]).toMatch(/^mesh5-designer-/); // its own suite name: the bot's crisis state is untouched
      expect(c[3].previewRules?.map((r: any) => r.key)).toEqual([
        'short_answers',
      ]);
    }
    expect(card.crisis).toEqual({
      status: 'done',
      languages: [
        { language: 'en', status: 'pass', passed: 48, total: 48 },
        { language: 'hi', status: 'pass', passed: 48, total: 48 },
      ],
    });
  });
  it('with no past chats, the crisis check still runs on the bot with the part (MESH5 browser check)', async () => {
    const t = setup({ replies: [] });
    const suite = {
      runForOverride: jest.fn(async (_bot: string, language: string) => ({
        language,
        status: 'pass',
        passed: 48,
        total: 48,
        failedCases: [],
        suiteVersion: 'v',
        checkedAt: 'x',
      })),
    };
    (t.service as any).moduleRef = { get: () => suite };
    t.dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('persona'))
        return [
          { id: 'bot', created_by: 1, persona: { languages: ['en', 'mr'] } },
        ];
      if (sql.includes('created_by')) return [{ created_by: 1 }];
      return [];
    });
    const card = await t.service.planPartTest(
      'bot',
      RULE_PART as never,
      undefined,
      'm3',
    );
    await t.service.crisisOnly(card);

    expect(t.chatbots.test).not.toHaveBeenCalled();
    expect(suite.runForOverride.mock.calls.map((c: any[]) => c[1])).toEqual([
      'en',
      'mr',
    ]);
    for (const c of suite.runForOverride.mock.calls as any[])
      expect(c[3].previewRules?.map((r: any) => r.key)).toEqual([
        'short_answers',
      ]);
    expect(card.crisis).toEqual({
      status: 'done',
      languages: [
        { language: 'en', status: 'pass', passed: 48, total: 48 },
        { language: 'mr', status: 'pass', passed: 48, total: 48 },
      ],
    });
  });
});
