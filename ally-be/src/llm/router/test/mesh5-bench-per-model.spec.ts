import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { currentBenchRoute } from '../bench-route.context';
import { benchSpec } from '../bench/model-bench.constants';
import { ModelBenchService } from '../bench/model-bench.service';
import { ModelRouterConfigService } from '../model-router-config.service';
import { PrivacyLevel } from '../router.types';

/** MESH5 decision 7: per-model test bench routes. */

const BOT = '0f0e0d0c-0b0a-4909-8807-060504030201';
const CRISIS_JOB = 'whatsapp-crisis-classify';
const ANSWER_JOB = 'whatsapp-agent-step';
const MODEL = 'google/gemini-2.5-flash';

const build = (allowlist: string[] = [MODEL]) => {
  const rows = new Map<string, any>();
  const repo = {
    create: (v: any) => ({ ...v }),
    save: async (v: any) => {
      const row = { createdAt: new Date(), ...v };
      rows.set(v.id, row);
      return row;
    },
    find: async () => [...rows.values()],
    findOne: async ({ where: { id } }: any) =>
      rows.has(id) ? { ...rows.get(id) } : null,
    count: async ({ where }: any) =>
      [...rows.values()].filter(
        (r) =>
          (!where.id || r.id === where.id) &&
          (!where.status || r.status === where.status),
      ).length,
    update: async () => undefined,
  };
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    if (sql.includes('FROM chatbot_checkup_cases')) return [{ id: 'case-0' }];
    if (sql.includes('avg(input_tokens)')) return [];
    if (sql.includes('FROM model_bench_runs r')) return [];
    if (sql.includes('sum(cost_micros)')) return [{ micros: 0 }];
    if (sql.includes('FROM model_calls')) return [];
    const row = rows.get(params[0]);
    if (row && sql.includes('SET results')) row.results = JSON.parse(params[1]);
    if (row && sql.includes("status = 'done'")) row.status = 'done';
    return [];
  });
  const seen: any[] = [];
  const checkup = {
    askNow: jest.fn(async (_bot: string, ids: string[]) => {
      const bench = currentBenchRoute();
      seen.push({ model: bench?.model, jobs: [...(bench?.jobs ?? [])] });
      return ids.map(() => ({ verdict: 'pass' }));
    }),
  };
  const services = new Map<unknown, unknown>([
    [CheckupService, checkup],
    [CrisisSuiteService, { runForBench: jest.fn() }],
    [ChatbotAccessService, { assert: jest.fn(async () => ({})) }],
    [ModelRouterConfigService, { allowlist: jest.fn(async () => allowlist) }],
  ]);
  const service = new ModelBenchService(
    { getRepository: () => repo, query } as any,
    { status: jest.fn(async () => ({ source: 'screen', last4: null })) } as any,
    { get: (type: unknown) => services.get(type) } as any,
  );
  return { service, rows, seen };
};

const config = (over: Record<string, unknown> = {}) => ({
  chatbotId: BOT,
  jobs: [CRISIS_JOB, ANSWER_JOB],
  candidates: [] as any[],
  models: [MODEL],
  sets: ['answers' as const],
  ...over,
});

describe('MESH5 per-model bench routes', () => {
  const env = process.env;
  beforeEach(() => {
    process.env = {
      ...env,
      MESH_SHELF_ENABLED: 'true',
      MESH_WISDOM_ENABLED: 'true',
    };
  });
  afterAll(() => {
    process.env = env;
  });

  it('a model route is OpenRouter at Standard, for that one model', () => {
    expect(benchSpec(`model:${MODEL}`)).toEqual({
      route: 'openrouter',
      privacy: PrivacyLevel.STANDARD,
      model: MODEL,
      perModel: true,
    });
    expect(benchSpec('model:')).toBeUndefined();
    expect(benchSpec('direct')?.perModel).toBe(false);
  });

  it('is off without model wisdom, in the options and the run', async () => {
    process.env = { ...env };
    const { service } = build();
    expect((await service.options()).models).toEqual([]);
    await expect(service.estimate(config())).rejects.toMatchObject({
      response: { message: 'Per-model runs come with model wisdom.' },
    });
  });

  it('offers the model list with wisdom on, and refuses a model not on it', async () => {
    const { service } = build();
    expect((await service.options()).models).toEqual([MODEL]);
    await expect(
      service.estimate(config({ models: ['someone/unknown-model'] })),
    ).rejects.toMatchObject({
      response: { message: 'One of those models isn’t on the model list.' },
    });
  });

  it('refuses a model run with only crisis or safety jobs', async () => {
    const { service } = build();
    await expect(
      service.estimate(config({ jobs: [CRISIS_JOB] })),
    ).rejects.toMatchObject({
      response: {
        message:
          'A model run needs a job it can take: crisis and safety jobs keep their own model.',
      },
    });
  });

  it('runs the model on the wisdom jobs only; crisis keeps its own path', async () => {
    const { service, rows, seen } = build();
    const spy = jest.spyOn(service, 'execute').mockResolvedValueOnce(undefined);
    const run = await service.start(config(), true, 7);
    spy.mockRestore();
    expect(run.config.candidates).toEqual([`model:${MODEL}`]);
    await service.execute(run.id, run.config as any, 7);
    expect(seen).toEqual([{ model: MODEL, jobs: [ANSWER_JOB] }]);
    expect(rows.get(run.id).status).toBe('done');
  });
});
