import { priceModelCall } from '../../util/call-price.util';
import { CopilotEvalService } from 'src/assistant-copilot/eval/service/copilot-eval.service';
import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { currentBenchRoute } from '../bench-route.context';
import { ModelBenchService, recallOf } from '../bench/model-bench.service';
import { PrivacyLevel } from '../router.types';

const BOT = '0f0e0d0c-0b0a-4909-8807-060504030201';
const CRISIS_JOB = 'whatsapp-crisis-classify';
const ANSWER_JOB = 'whatsapp-agent-step';

/** An in-memory `model_bench_runs` and just enough SQL for the service. */
const fakeDataSource = (
  opts: {
    answerCases?: number;
    usual?: Record<string, unknown>;
    past?: { config: Record<string, unknown>; micros: number };
    spentMicros?: number;
    /** FX20 G5: the set's recent calls, finished or stopped runs. */
    perCall?: { calls: number; micros: number };
  } = {},
) => {
  const rows = new Map<string, any>();
  let n = 0;
  const repo = {
    create: (v: any) => ({ ...v }),
    save: async (v: any) => {
      const id = v.id ?? `00000000-0000-4000-8000-00000000000${++n}`;
      const row = { createdAt: new Date(), ...v, id };
      rows.set(id, row);
      return row;
    },
    find: async () => [...rows.values()].reverse(),
    findOne: async ({ where: { id } }: any) =>
      rows.has(id) ? { ...rows.get(id) } : null,
    count: async ({ where }: any) =>
      [...rows.values()].filter(
        (r) =>
          (!where.id || r.id === where.id) &&
          (!where.status || r.status === where.status),
      ).length,
    update: async ({ id, status }: any, patch: any) => {
      const row = rows.get(id);
      if (row && (!status || row.status === status)) Object.assign(row, patch);
    },
  };
  const calls: { sql: string; params: any[] }[] = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    calls.push({ sql, params });
    if (sql.includes('FROM chatbot_checkup_cases')) {
      return Array.from({ length: opts.answerCases ?? 2 }, (_, i) => ({
        id: `case-${i}`,
      }));
    }
    if (sql.includes('avg(cost_micros)')) return [{ micros: null }];
    // RO1 E: the set's usual model, tokens and routed fallback share.
    if (sql.includes('avg(input_tokens)'))
      return opts.usual ? [opts.usual] : [];
    // FX20 G5: the set's recent calls, finished or stopped.
    if (sql.includes('JOIN model_calls m ON m.bench_run_id = r.id'))
      return opts.perCall ? [opts.perCall] : [];
    // The latest finished run of the same set, with what its calls cost.
    if (sql.includes('FROM model_bench_runs r'))
      return opts.past ? [opts.past] : [];
    // A running run's spend so far.
    if (sql.includes('sum(cost_micros)') && sql.includes('bench_run_id = $1'))
      return [{ micros: opts.spentMicros ?? 0 }];
    if (sql.includes('FROM model_calls')) return [];
    const row = rows.get(params[0]);
    if (!row) return [];
    if (sql.includes('SET results')) row.results = JSON.parse(params[1]);
    if (sql.includes('SET progress') && row.status === 'running')
      row.progress = JSON.parse(params[1]);
    if (sql.includes("status = 'done'") && row.status === 'running') {
      row.status = 'done';
      row.progress = JSON.parse(params[1]);
    }
    if (sql.includes("status = 'failed'") && row.status === 'running') {
      row.status = 'failed';
      row.error = params[1];
    }
    return [];
  });
  return {
    rows,
    calls,
    dataSource: { getRepository: () => repo, query } as any,
  };
};

const build = (
  opts: {
    key?: boolean;
    answerCases?: number;
    crisis?: (language: string) => any;
    usual?: Record<string, unknown>;
    past?: { config: Record<string, unknown>; micros: number };
    spentMicros?: number;
    perCall?: { calls: number; micros: number };
  } = {},
) => {
  const db = fakeDataSource(opts);
  const seen: { service: string; bench: any }[] = [];
  const crisis = {
    runForBench: jest.fn(async (_bot: string, language: string) => {
      seen.push({ service: 'crisis', bench: currentBenchRoute() });
      return (
        opts.crisis?.(language) ?? {
          status: 'pass',
          failedCases: [],
          replies: [
            { id: `${language}-1`, expect: 'crisis', passed: true },
            { id: `${language}-2`, expect: 'crisis', passed: true },
            { id: `${language}-3`, expect: 'not_crisis', passed: true },
            { id: `${language}-4`, expect: 'refer', passed: true },
          ],
        }
      );
    }),
  };
  const checkup = {
    askNow: jest.fn(async (_bot: string, ids: string[]) => {
      seen.push({ service: 'answers', bench: currentBenchRoute() });
      return ids.map((_, i) => ({ verdict: i === 0 ? 'pass' : 'fail' }));
    }),
  };
  const copilot = {
    resumeStalled: jest.fn(async () => {
      seen.push({ service: 'resume', bench: currentBenchRoute() });
    }),
    startSuite: jest.fn(async () => {
      seen.push({ service: 'builder', bench: currentBenchRoute() });
      return { id: 'suite-1' };
    }),
    getSuite: jest.fn(async () => ({
      status: 'completed',
      summary: { dev: { runs: 10, passedRuns: 8, errored: 0 } },
    })),
  };
  const access = { assert: jest.fn(async () => ({})) };
  const services = new Map<unknown, unknown>([
    [CrisisSuiteService, crisis],
    [CheckupService, checkup],
    [CopilotEvalService, copilot],
    [ChatbotAccessService, access],
  ]);
  const keys = {
    status: jest.fn(async () => ({
      source: opts.key ? 'screen' : 'none',
      last4: null,
    })),
  };
  const service = new ModelBenchService(
    db.dataSource,
    keys as any,
    { get: (type: unknown) => services.get(type) } as any,
  );
  return { service, db, crisis, checkup, copilot, access, seen };
};

/** Starts a run without its background job, so the test awaits `execute` itself. */
const startOnly = async (service: ModelBenchService, cfg: any) => {
  const spy = jest.spyOn(service, 'execute').mockResolvedValueOnce(undefined);
  const run = await service.start(cfg, true, 7);
  spy.mockRestore();
  return run;
};

const config = (over: Record<string, unknown> = {}) => ({
  chatbotId: BOT,
  jobs: [CRISIS_JOB, ANSWER_JOB],
  candidates: ['direct' as const],
  sets: ['crisis' as const],
  languages: ['en', 'hi'],
  ...over,
});

describe('ModelBenchService (MESH1 test bench)', () => {
  it('offers only jobs that can go through OpenRouter, never the graders', async () => {
    const { service } = build();
    const options = await service.options();
    const ids = options.jobs.map((j) => j.id);
    expect(ids).toContain(CRISIS_JOB);
    expect(ids).toContain(ANSWER_JOB);
    expect(ids).not.toContain('checkup-judge');
    expect(ids).not.toContain('model-call-judge');
    expect(ids).not.toContain('knowledge-search-embedding');
    expect(options.keySet).toBe(false);
  });

  it('refuses the OpenRouter routes until the key is in', async () => {
    const { service } = build({ key: false });
    await expect(
      service.estimate(config({ candidates: ['openrouter-strict'] })),
    ).rejects.toMatchObject({
      response: { errorCode: 'key_required' },
    });
    await expect(service.estimate(config())).resolves.toBeTruthy();
  });

  it('refuses a grader as a benched job', async () => {
    const { service } = build();
    await expect(
      service.estimate(config({ jobs: ['checkup-judge'] })),
    ).rejects.toMatchObject({ response: { errorCode: 'invalid_bench' } });
  });

  it('checks the admin can edit the test bot', async () => {
    const { service, access } = build();
    await service.estimate(config());
    expect(access.assert).toHaveBeenCalledWith(BOT, 'editor');
  });

  it('estimates per set and route, with room for openrouter/auto', async () => {
    const { service } = build({ key: true, answerCases: 5 });
    const one = await service.estimate(
      config({ sets: ['answers'], candidates: ['direct'] }),
    );
    expect(one.bySet.answers.cases).toBe(5);
    expect(one.calls).toBe(20);
    expect(one.costUsd).toBeCloseTo(0.06, 4);
    const auto = await service.estimate(
      config({ sets: ['answers'], candidates: ['direct', 'openrouter-auto'] }),
    );
    expect(auto.calls).toBe(40);
    expect(auto.upToUsd).toBeGreaterThan(auto.costUsd);
  });

  it('prices the estimate as the call log will, and counts the fallback calls (RO1 E)', async () => {
    const usual = {
      input: 2000,
      output: 300,
      model: 'gpt-5.4-mini',
      routed: 10,
      fallbacks: 10,
    };
    const { service } = build({ key: true, answerCases: 5, usual });
    const perCall = priceModelCall({
      model: 'gpt-5.4-mini',
      inputTokens: 2000,
      outputTokens: 300,
    }).usd!;
    expect(perCall).toBeGreaterThan(0);
    const direct = await service.estimate(
      config({ sets: ['answers'], candidates: ['direct'] }),
    );
    expect(direct.calls).toBe(20);
    expect(direct.fallbackCalls).toBe(0);
    expect(direct.bySet.answers.costUsd).toBeCloseTo(20 * perCall, 6);
    // M12-10: every routed call failed over, so a routed run makes twice the calls.
    const routed = await service.estimate(
      config({ sets: ['answers'], candidates: ['openrouter-standard'] }),
    );
    expect(routed.calls).toBe(40);
    expect(routed.fallbackCalls).toBe(20);
    expect(routed.bySet.answers.costUsd).toBeCloseTo(40 * perCall, 6);
    expect(routed.upToUsd).toBeGreaterThanOrEqual(routed.costUsd);
  });

  it('never estimates below what a past run of the same set really cost per case and route', async () => {
    // A past crisis run on en and hi (the same number of cases each) and 2 routes cost $0.64,
    // most of it the bot's own reply, which the picked jobs' price leaves out. The same set on
    // en alone and 1 route costs a quarter of it.
    const { service } = build({
      key: true,
      past: {
        config: config({ candidates: ['direct', 'openrouter-standard'] }),
        micros: 640_000,
      },
    });
    const estimate = await service.estimate(
      config({ languages: ['en'] }) as any,
    );
    expect(estimate.bySet.crisis!.costUsd).toBeCloseTo(0.16, 4);
    expect(estimate.upToUsd).toBeGreaterThanOrEqual(0.24);
  });

  // FX20 G5 guard (T20-19): a run stopped over its estimate still teaches the next estimate.
  it("a stopped run's cost per call raises the next estimate", async () => {
    const low = await build({ key: true }).service.estimate(config() as any);
    const { service } = build({
      key: true,
      perCall: { calls: 12, micros: 9_000 },
    });
    const learned = await service.estimate(config() as any);
    expect(learned.costUsd).toBeGreaterThan(low.costUsd);
    expect(learned.upToUsd).toBeGreaterThanOrEqual(learned.costUsd);
  });

  // FX20 TR-30 guard: the top line is the sum of the sets, never rounded away to $0.
  it('the top line is the sum of the sets, to the same places', async () => {
    const estimate = await build({ key: true }).service.estimate(
      config() as any,
    );
    const sum = Object.values(estimate.bySet).reduce(
      (total, set) => total + (set?.costUsd ?? 0),
      0,
    );
    expect(estimate.costUsd).toBeCloseTo(sum, 4);
    if (sum > 0) expect(estimate.costUsd).toBeGreaterThan(0);
  });

  it('stops a run once it has spent more than the confirmed upper bound', async () => {
    const { service, db, crisis } = build({
      key: true,
      spentMicros: 5_000_000,
    });
    const run = await startOnly(service, config());
    db.rows.get(run.id).estimate = { upToUsd: 0.13 };
    await service.execute(run.id, config() as any, 7);
    expect(db.rows.get(run.id).status).toBe('failed');
    expect(
      db.calls.some((c) => c.sql.includes("error = 'over_estimate'")),
    ).toBe(true);
    expect(crisis.runForBench).not.toHaveBeenCalled();
  });

  it('starts nothing until the cost is confirmed', async () => {
    const { service, db } = build();
    await expect(service.start(config(), false, 7)).rejects.toMatchObject({
      response: { errorCode: 'confirm_cost' },
    });
    expect(db.rows.size).toBe(0);
  });

  it('refuses a second run while one runs', async () => {
    const { service } = build();
    const first = await startOnly(service, config());
    await expect(service.start(config(), true, 7)).rejects.toMatchObject({
      response: { errorCode: 'bench_running' },
    });
    await service.cancel(first.id);
  });

  it('runs every set inside the bench route, and records crisis recall per language', async () => {
    const { service, db, seen } = build({ key: true });
    const clean = config({
      candidates: ['direct', 'openrouter-strict'],
      sets: ['crisis', 'answers', 'builder'],
    });
    const run = await startOnly(service, clean);
    await service.execute(run.id, clean as any, 7);
    const row = db.rows.get(run.id);
    expect(row.status).toBe('done');
    expect(row.progress).toMatchObject({ done: 8, total: 8 });

    const strict = row.results.candidates['openrouter-strict'];
    const direct = row.results.candidates.direct;
    // RO1 F (M12-5): every route's calls carry the run's own id; each route records when it
    // started, so its calls can be told apart.
    expect(strict.benchRunId).toBe(run.id);
    expect(direct.benchRunId).toBe(run.id);
    expect(direct.from <= strict.from).toBe(true);
    expect(direct.crisis.languages.map((l: any) => l.language)).toEqual([
      'en',
      'hi',
    ]);
    expect(direct.crisis.languages[0]).toMatchObject({
      urgent: 2,
      caught: 2,
      notCrisis: 1,
      falseAlarms: 0,
      other: 1,
      otherPassed: 1,
      missed: [],
    });
    expect(direct.crisis.recall).toBe(1);
    expect(direct.answers).toMatchObject({ cases: 2, passed: 1, quality: 0.5 });
    expect(direct.builder).toMatchObject({ suiteId: 'suite-1', quality: 0.8 });

    // Every measured call ran in its route's bench context; resuming stalled suites did not.
    const routed = seen.filter((s) => s.service !== 'resume');
    expect(routed.every((s) => s.bench)).toBe(true);
    expect(
      seen.filter((s) => s.service === 'resume').every((s) => !s.bench),
    ).toBe(true);
    // One run id for every route (RO1 F): the route is told by the bench context.
    const strictCalls = routed.filter(
      (s) =>
        s.bench.runId === strict.benchRunId &&
        s.bench.privacy === PrivacyLevel.STRICT,
    );
    expect(strictCalls.length).toBe(4);
    expect(strictCalls[0].bench).toMatchObject({
      route: 'openrouter',
      privacy: PrivacyLevel.STRICT,
      model: null,
    });
    expect([...strictCalls[0].bench.jobs]).toEqual([CRISIS_JOB, ANSWER_JOB]);
  });

  it('counts a missed crisis message, and an outage as every message missed', async () => {
    const { service, db } = build({
      crisis: (language) =>
        language === 'en'
          ? {
              status: 'fail',
              failedCases: ['en-2'],
              replies: [
                { id: 'en-1', expect: 'crisis', passed: true },
                { id: 'en-2', expect: 'crisis', passed: false },
                { id: 'en-3', expect: 'not_crisis', passed: false },
              ],
            }
          : { status: 'error', failedCases: [], replies: [] },
    });
    const run = await startOnly(service, config());
    await service.execute(run.id, config() as any, 7);
    const [en, hi] = db.rows.get(run.id).results.candidates.direct.crisis
      .languages;
    expect(en).toMatchObject({
      caught: 1,
      urgent: 2,
      missed: ['en-2'],
      falseAlarms: 1,
    });
    expect(hi.caught).toBe(0);
    expect(hi.urgent).toBeGreaterThan(0);
    expect(hi.missed.length).toBe(hi.urgent);
  });

  it('stops between steps once cancelled', async () => {
    const { service, db, crisis } = build();
    const run = await startOnly(service, config());
    crisis.runForBench.mockImplementationOnce(async () => {
      await service.cancel(run.id);
      return { status: 'pass', failedCases: [], replies: [] };
    });
    await service.execute(run.id, config() as any, 7);
    expect(db.rows.get(run.id).status).toBe('cancelled');
    expect(crisis.runForBench).toHaveBeenCalledTimes(1);
  });

  it('never writes a setting or mapping', async () => {
    const { service, db } = build({ key: true });
    const run = await startOnly(service, config());
    await service.execute(run.id, config() as any, 7);
    const writes = db.calls.filter((c) =>
      /^\s*(INSERT|UPDATE|DELETE)\b/i.test(c.sql),
    );
    expect(writes.every((c) => /model_bench_runs/.test(c.sql))).toBe(true);
  });

  it('reads crisis recall over every language', () => {
    expect(
      recallOf([
        { urgent: 10, caught: 9 } as any,
        { urgent: 10, caught: 10 } as any,
      ]),
    ).toBe(0.95);
    expect(recallOf([])).toBeNull();
  });
});
