import { LlmTargetSource } from 'src/llm/service/llm-target-resolver.service';
import { PrivacyLevel, RouteTaken } from 'src/llm/router/router.types';
import { LlmCompletionService } from '../llm-completion.service';

/**
 * MESH1: a Good Bots call through the router. The router off must be today's
 * call exactly (same adapter, same model); only the call-log row is new.
 */
describe('LlmCompletionService with the model router', () => {
  const final = (text: string, usage: Record<string, unknown> = {}) =>
    async function* () {
      yield {
        type: 'final',
        message: {
          content: [{ type: 'text', text }],
          stopReason: 'end_turn',
          usage: { inputTokens: 10, outputTokens: 2, ...usage },
        },
      };
    };

  const build = (opts: {
    enabled?: boolean;
    jobsOn?: string[];
    sendAllDirect?: boolean;
    privacy?: PrivacyLevel;
    openRouterFails?: any[];
    anthropicKey?: boolean;
    modelChoice?: any;
    table?: Map<string, any>;
    mapped?: Set<string>;
    source?: LlmTargetSource;
  }) => {
    const target = {
      provider: 'openai',
      model: 'gpt-5.4-mini',
      temperature: undefined,
      source: opts.source ?? LlmTargetSource.TIER,
      fallbackEnabled: true,
      tierModel: 'gpt-5.4',
    };
    const calls: { via: string; model: string; extraBody?: any }[] = [];
    const failures = [...(opts.openRouterFails ?? [])];
    const factory = {
      create: jest.fn((provider: string, model: string) => ({
        name: provider,
        stream: (request: any) => {
          calls.push({ via: provider, model: request.model ?? model });
          return final('direct')();
        },
      })),
      createForRoute: jest.fn((decision: any) => ({
        name: 'openrouter',
        stream: () => {
          calls.push({
            via: 'openrouter',
            model: decision.openRouterModel,
            extraBody: decision.providerPrefs,
          });
          const fail = failures.shift();
          if (fail) throw fail;
          return final('routed', {
            costUsd: 0.0002,
            providerServed: 'Azure',
          })();
        },
      })),
      isConfigured: jest.fn(
        (provider: string) => provider !== 'anthropic' || !!opts.anthropicKey,
      ),
    };
    const settings = {
      routing: async () => ({
        routerEnabled: opts.enabled ?? false,
        jobsOn: new Set(opts.jobsOn ?? []),
        sendAllDirect: opts.sendAllDirect ?? false,
        unavailable: {
          expired: new Set<string>(),
          noStrictProvider: new Set<string>(),
          // RO1 D: the models' Strict providers, as the model check lists them.
          strictProviders: new Map(
            ['openai/gpt-5.4-mini', 'openai/gpt-5.4'].map((m) => [
              m,
              [{ tag: 'azure', name: 'Azure' }],
            ]),
          ),
        },
        table: opts.table,
        mapped: opts.mapped,
      }),
      openRouter: async () => ({
        apiKey: 'sk-or-v1-screen-key',
        baseUrl: 'https://openrouter.ai/api/v1',
      }),
      bot: jest.fn(async () => ({
        chatbotId: '11111111-1111-4111-8111-111111111111',
        accountId: 7,
        privacy: opts.privacy ?? PrivacyLevel.STRICT,
        modelChoice: opts.modelChoice ?? { mode: 'standard' },
        language: 'mr',
        template: 'clinic',
      })),
    };
    const modelCalls = { record: jest.fn(async () => undefined) };
    const llmUsage = { record: jest.fn() };
    const service = new LlmCompletionService(
      { resolve: jest.fn(async () => target) } as any,
      factory as any,
      llmUsage as any,
      settings as any,
      modelCalls as any,
    );
    return { service, calls, modelCalls, llmUsage, factory };
  };

  const request = {
    taskId: 'whatsapp-campaign-draft',
    task: null,
    prompt: 'draft',
    maxTokens: 200,
    chatbotId: '11111111-1111-4111-8111-111111111111',
  };

  it('with the router off, makes today’s call and only logs it', async () => {
    const { service, calls, modelCalls, factory } = build({
      jobsOn: ['whatsapp-campaign-draft'],
    });
    const result = await service.complete(request);
    expect(result.text).toBe('direct');
    expect(calls).toEqual([{ via: 'openai', model: 'gpt-5.4-mini' }]);
    expect(factory.createForRoute).not.toHaveBeenCalled();
    expect(modelCalls.record).toHaveBeenCalledWith(
      expect.objectContaining({
        job: 'whatsapp-campaign-draft',
        route: RouteTaken.DIRECT,
        ok: true,
        botLanguage: 'mr',
        templateType: 'clinic',
      }),
    );
  });

  it('leaves a call that is not a Good Bots job alone (no bot lookup, no log)', async () => {
    const { service, modelCalls } = build({ enabled: true });
    await service.complete({ ...request, taskId: 'track-quiz-grading' });
    expect(modelCalls.record).not.toHaveBeenCalled();
  });

  it('routes a switched-on job through OpenRouter at the bot’s privacy level', async () => {
    const { service, calls, modelCalls } = build({
      enabled: true,
      jobsOn: ['whatsapp-campaign-draft'],
    });
    const result = await service.complete(request);
    expect(result.text).toBe('routed');
    expect(calls).toEqual([
      {
        via: 'openrouter',
        model: 'openai/gpt-5.4-mini',
        extraBody: { zdr: true, data_collection: 'deny', only: ['azure'] },
      },
    ]);
    expect(modelCalls.record).toHaveBeenCalledWith(
      expect.objectContaining({
        route: RouteTaken.OPENROUTER,
        privacyLevel: PrivacyLevel.STRICT,
        providerServed: 'Azure',
        costUsd: 0.0002,
        ok: true,
      }),
    );
  });

  it('falls back once, at the same privacy level, and logs both attempts', async () => {
    const { service, calls, modelCalls } = build({
      enabled: true,
      jobsOn: ['whatsapp-campaign-draft'],
      openRouterFails: [
        Object.assign(new Error('no provider'), { status: 503 }),
      ],
    });
    const result = await service.complete(request);
    expect(calls.map((c) => [c.model, c.extraBody])).toEqual([
      [
        'openai/gpt-5.4-mini',
        { zdr: true, data_collection: 'deny', only: ['azure'] },
      ],
      [
        'openai/gpt-5.4',
        { zdr: true, data_collection: 'deny', only: ['azure'] },
      ],
    ]);
    expect(result.fellBackFrom).toMatchObject({
      provider: 'openrouter',
      reason: '503_no_provider',
    });
    const rows = modelCalls.record.mock.calls.map(([row]: any[]) => row);
    expect(
      rows.map((r: any) => [r.ok, r.errorCode ?? null, r.fallbackUsed]),
    ).toEqual([
      [false, '503_no_provider', false],
      [true, null, true],
    ]);
  });

  // FX20 B1 guard (T20-1): every routed job ends in an answer. A 400, a timeout or output that
  // doesn't parse, on OpenRouter and on its retry, goes direct with today's default.
  it.each([
    [
      'a 400 (grammar too large)',
      Object.assign(new Error('400'), { status: 400 }),
    ],
    [
      'a timeout',
      Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
    ],
    [
      'bad JSON',
      new SyntaxError('Unexpected non-whitespace character after JSON'),
    ],
  ])(
    'after %s on OpenRouter, answers direct with fallback_used',
    async (_c, fail) => {
      const { service, calls, modelCalls } = build({
        enabled: true,
        jobsOn: ['whatsapp-campaign-draft'],
        openRouterFails: [fail, fail],
      });
      const result = await service.complete(request);
      expect(result.text).toBe('direct');
      expect(calls[calls.length - 1]).toEqual({
        via: 'openai',
        model: 'gpt-5.4-mini',
      });
      expect(result.fellBackFrom).toMatchObject({ provider: 'openrouter' });
      const rows = modelCalls.record.mock.calls.map(([row]: any[]) => row);
      expect(rows[rows.length - 1]).toMatchObject({
        ok: true,
        route: RouteTaken.DIRECT,
        fallbackUsed: true,
      });
      expect(rows.slice(0, -1).every((r: any) => !r.ok)).toBe(true);
    },
  );

  it('never goes direct on an own-key route or for a never-fallback job (Ally would pay)', () => {
    const { service } = build({});
    const may = (job: any, decision: any) =>
      (service as any).mayGoDirect(
        job,
        decision,
        Object.assign(new Error(), { status: 400 }),
      );
    expect(may({ neverFallback: false }, { keySource: 'ally' })).toBe(true);
    expect(may({ neverFallback: false }, { keySource: 'own' })).toBe(false);
    expect(may({ neverFallback: true }, { keySource: 'ally' })).toBe(false);
  });

  it('with the emergency switch on, goes straight to the vendor', async () => {
    const { service, calls, modelCalls } = build({
      enabled: true,
      jobsOn: ['whatsapp-campaign-draft'],
      sendAllDirect: true,
    });
    await service.complete(request);
    expect(calls).toEqual([{ via: 'openai', model: 'gpt-5.4-mini' }]);
    expect(modelCalls.record).toHaveBeenCalledWith(
      expect.objectContaining({ route: RouteTaken.EMERGENCY_DIRECT }),
    );
  });

  it('routes with the key from Assistants admin and the model mapped there', async () => {
    const { routerJob } = await import('src/llm/router/router-table.constants');
    const job = routerJob('whatsapp-campaign-draft')!;
    const { service, calls, factory } = build({
      enabled: true,
      jobsOn: ['whatsapp-campaign-draft'],
      source: LlmTargetSource.PROMPT,
      table: new Map([[job.id, { ...job, model: 'openai/gpt-5.4' }]]),
      mapped: new Set([job.id]),
    });
    await service.complete(request);
    expect(calls[0]).toMatchObject({
      via: 'openrouter',
      model: 'openai/gpt-5.4',
    });
    expect(factory.createForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-5.4' }),
      'openai',
      {
        apiKey: 'sk-or-v1-screen-key',
        baseUrl: 'https://openrouter.ai/api/v1',
      },
    );
  });
});
