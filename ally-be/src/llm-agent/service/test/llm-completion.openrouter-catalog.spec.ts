import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { runtimesForProvider } from 'src/llm/constants/llm-model-registry.constants';
import { isOpenRouterModel, sameModel } from 'src/llm/router/openrouter-model';
import {
  inferProvider,
  LlmTargetSource,
} from 'src/llm/service/llm-target-resolver.service';
import { LlmCompletionService } from '../llm-completion.service';

/**
 * 12-17: OpenRouter as a catalog provider. A model id with a vendor prefix
 * (`google/gemini-2.5-flash`) is called through OpenRouter with Ally's key at the Standard
 * privacy level; a bare id still goes to its vendor, so one model can be picked either way.
 */
describe('OpenRouter catalog models (12-17)', () => {
  const streamOf = (text: string) =>
    async function* () {
      yield {
        type: 'final',
        message: {
          content: [{ type: 'text', text }],
          stopReason: 'end_turn',
          usage: { inputTokens: 5, outputTokens: 2 },
        },
      };
    };

  const build = (opts: {
    target: Record<string, unknown>;
    routerSettings?: boolean;
    openRouterFails?: boolean;
  }) => {
    const calls: { provider: string; model: string }[] = [];
    const adapter = (name: string, fail?: boolean) => ({
      name,
      stream: (request: { model: string }) => {
        calls.push({ provider: name, model: request.model });
        if (fail) {
          const error = new Error('upstream down');
          (error as Error & { status: number }).status = 503;
          throw error;
        }
        return streamOf('ok')();
      },
    });
    const factory = {
      create: jest.fn((provider: string) => adapter(provider)),
      createOpenRouter: jest.fn(() =>
        adapter('openrouter', opts.openRouterFails),
      ),
      envOpenRouter: { apiKey: 'env-key', baseUrl: 'https://or.test' },
      isConfigured: jest.fn(() => true),
    };
    const routerSettings = {
      openRouter: jest.fn(async () => ({
        apiKey: 'screen-key',
        baseUrl: 'https://or.test',
      })),
      // No Good Bots routing for these calls.
      routing: jest.fn(),
      bot: jest.fn(),
    };
    const llmUsage = { record: jest.fn() };
    const target = {
      temperature: undefined,
      source: LlmTargetSource.TIER,
      fallbackEnabled: true,
      tierModel: 'gemini-2.5-flash',
      ...opts.target,
    };
    const resolver = { resolve: jest.fn(async () => target) };
    const service = new LlmCompletionService(
      resolver as never,
      factory as never,
      llmUsage as never,
      (opts.routerSettings === false ? undefined : routerSettings) as never,
    );
    return { service, factory, routerSettings, llmUsage, calls };
  };

  const request = {
    taskId: 'track-quiz-grading',
    task: LlmTask.UNKNOWN,
    prompt: 'hello',
    maxTokens: 100,
  };

  it('calls an OpenRouter model through OpenRouter with the screen key, never training on the data', async () => {
    const { service, factory, llmUsage, calls } = build({
      target: { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
    });

    const result = await service.complete(request);

    expect(factory.create).not.toHaveBeenCalled();
    expect(factory.createOpenRouter).toHaveBeenCalledWith(
      { apiKey: 'screen-key', baseUrl: 'https://or.test' },
      { data_collection: 'deny' },
    );
    expect(calls).toEqual([
      { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
    ]);
    expect(result).toMatchObject({
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash',
    });
    expect(llmUsage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'openrouter',
        model: 'google/gemini-2.5-flash',
      }),
    );
  });

  it('uses the env key where the router settings are not wired (eval sandboxes)', async () => {
    const { service, factory } = build({
      target: { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
      routerSettings: false,
    });

    await service.complete(request);

    expect(factory.createOpenRouter).toHaveBeenCalledWith(
      { apiKey: 'env-key', baseUrl: 'https://or.test' },
      { data_collection: 'deny' },
    );
  });

  it('falls back to the floor on its own provider when OpenRouter fails', async () => {
    const { service, calls } = build({
      target: { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
      openRouterFails: true,
    });

    const result = await service.complete(request);

    expect(calls).toEqual([
      { provider: 'openrouter', model: 'google/gemini-2.5-flash' },
      { provider: 'gemini', model: 'gemini-2.5-flash' },
    ]);
    expect(result.fellBackFrom).toMatchObject({ provider: 'openrouter' });
  });

  it('still sends a bare model to its vendor', async () => {
    const { service, factory } = build({
      target: { provider: 'gemini', model: 'gemini-2.5-flash' },
    });

    await service.complete(request);

    expect(factory.create).toHaveBeenCalledWith('gemini', 'gemini-2.5-flash');
    expect(factory.createOpenRouter).not.toHaveBeenCalled();
  });

  describe('ids, providers and prices', () => {
    it('reads the route from the id', () => {
      expect(isOpenRouterModel('google/gemini-2.5-flash')).toBe(true);
      expect(isOpenRouterModel('gemini-2.5-flash')).toBe(false);
      expect(inferProvider('google/gemini-2.5-flash')).toBe('openrouter');
      expect(inferProvider('anthropic/claude-sonnet-5.5')).toBe('openrouter');
      expect(inferProvider('gemini-2.5-flash')).toBe('gemini');
      expect(inferProvider('mystery-model')).toBe('openai');
    });

    it('counts one model reached two ways as one model', () => {
      expect(sameModel('google/gemini-2.5-flash', 'gemini-2.5-flash')).toBe(
        true,
      );
      expect(
        sameModel('anthropic/claude-sonnet-5.5', 'claude-sonnet-5-5'),
      ).toBe(true);
      expect(sameModel('openai/gpt-4.1-mini', 'gpt-4.1')).toBe(false);
    });

    it('prices an OpenRouter id as its model', () => {
      expect(computeCostUsd('google/gemini-2.5-flash', 1_000_000, 0)).toEqual(
        computeCostUsd('gemini-2.5-flash', 1_000_000, 0),
      );
      expect(
        computeCostUsd('google/gemini-2.5-flash', 1_000_000, 0).priced,
      ).toBe(true);
    });

    it('runs in ally-be and ally-ai, not the voice agent', () => {
      expect(runtimesForProvider('openrouter').sort()).toEqual([
        'ally-ai',
        'ally-be',
      ]);
    });
  });
});
