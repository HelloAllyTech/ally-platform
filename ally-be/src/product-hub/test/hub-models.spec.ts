import { LlmRuntime } from 'src/llm/constants/llm-model-registry.constants';

import { LlmHubClassifier } from '../front-door/hub-classifier';

import {
  HUB_MODEL_DEFAULTS,
  HubModelRuleError,
  HubModelsService,
  hubModels,
  patchHubModels,
  pickHubModel,
  storedHubModels,
} from '../hub-models';

/**
 * 12-17: Settings › Models. Each Hub call's model comes from three layers, the latest winning:
 * the call's code default, the Hub role in Settings › Models, then the Hub prompt's own model in
 * the Skills Store. An empty setting must give exactly today's models.
 */

type Row = {
  model: string;
  label?: string;
  provider: string;
  runtimes?: LlmRuntime[];
};

function service(
  opts: {
    stored?: Record<string, unknown> | null;
    promptModels?: Record<string, string>;
    catalog?: Row[];
    readFails?: boolean;
  } = {},
) {
  const resolves: unknown[] = [];
  const dataSource = {
    getRepository: () => ({
      findOne: async () => {
        if (opts.readFails) throw new Error('db down');
        return opts.stored === null ? null : { models: opts.stored ?? {} };
      },
    }),
  };
  const resolver = {
    resolve: async (o: {
      promptCode?: string;
      fallbackModel: string;
      model?: string;
    }) => {
      resolves.push(o);
      const fromPrompt = o.promptCode
        ? opts.promptModels?.[o.promptCode]
        : undefined;
      return { model: fromPrompt ?? o.fallbackModel };
    },
  };
  const catalog = {
    getModels: async (runtime: LlmRuntime) =>
      (opts.catalog ?? [])
        .filter((r) =>
          (r.runtimes ?? [LlmRuntime.ALLY_AI, LlmRuntime.ALLY_BE]).includes(
            runtime,
          ),
        )
        .map((r) => ({ label: r.model, ...r })),
  };
  return {
    svc: new HubModelsService(
      dataSource as never,
      resolver as never,
      catalog as never,
    ),
    resolves,
  };
}

describe('Hub models (12-17, Settings › Models)', () => {
  describe('the stored setting', () => {
    it("reads {} (and junk) as today's models", () => {
      expect(hubModels({})).toEqual(HUB_MODEL_DEFAULTS);
      expect(hubModels(null)).toEqual(HUB_MODEL_DEFAULTS);
      expect(storedHubModels({ drafter: '', critic: 7, other: 'x' })).toEqual(
        {},
      );
      expect(HUB_MODEL_DEFAULTS).toEqual({
        drafter: 'gemini-3-flash-preview',
        critic: 'gemini-2.5-flash',
        backup: 'gemini-2.5-flash',
      });
    });

    it('a patch takes listed models, clears with null, and refuses the rest', () => {
      const choices = new Set(['gpt-4.1-mini', 'gemini-2.5-pro']);
      expect(patchHubModels({}, { drafter: 'gpt-4.1-mini' }, choices)).toEqual({
        drafter: 'gpt-4.1-mini',
      });
      expect(
        patchHubModels({ drafter: 'gpt-4.1-mini' }, { drafter: null }, choices),
      ).toEqual({});
      expect(() =>
        patchHubModels({}, { drafter: 'not-listed' }, choices),
      ).toThrow(HubModelRuleError);
      expect(() =>
        patchHubModels({}, { judge: 'gpt-4.1-mini' }, choices),
      ).toThrow(/no Hub model called "judge"/);
    });

    it('refuses a critic on the same model as the drafter', () => {
      const choices = new Set(['gemini-2.5-flash', 'gpt-4.1-mini']);
      // Today's critic is gemini-2.5-flash: the drafter cannot move onto it.
      expect(() =>
        patchHubModels({}, { drafter: 'gemini-2.5-flash' }, choices),
      ).toThrow(/critic must be a different model/);
      expect(
        patchHubModels(
          {},
          { drafter: 'gemini-2.5-flash', critic: 'gpt-4.1-mini' },
          choices,
        ),
      ).toEqual({ drafter: 'gemini-2.5-flash', critic: 'gpt-4.1-mini' });
    });

    it('12-17: one model through OpenRouter and direct is still one grader', () => {
      const choices = new Set(['google/gemini-2.5-flash', 'gpt-4.1-mini']);
      // Today's critic is gemini-2.5-flash, direct: the drafter cannot take it via OpenRouter.
      expect(() =>
        patchHubModels({}, { drafter: 'google/gemini-2.5-flash' }, choices),
      ).toThrow(/critic must be a different model/);
    });
  });

  describe('which model a call uses', () => {
    it("an empty setting and no prompt models give today's models", async () => {
      const { svc } = service();
      await expect(
        svc.pick({ taskId: 't', role: 'drafter', promptCode: 'p' }),
      ).resolves.toEqual({
        model: 'gemini-3-flash-preview',
        backup: 'gemini-2.5-flash',
      });
      // The critic's backup is the same model: no retry.
      await expect(
        svc.pick({ taskId: 't', role: 'critic', promptCode: 'p' }),
      ).resolves.toEqual({ model: 'gemini-2.5-flash', backup: null });
    });

    it('the Hub role beats the code default, and the prompt beats the role', async () => {
      const { svc, resolves } = service({
        stored: { drafter: 'gpt-4.1-mini' },
        promptModels: { special: 'gemini-2.5-pro' },
      });
      expect(
        (await svc.pick({ taskId: 't', role: 'drafter', promptCode: 'plain' }))
          .model,
      ).toBe('gpt-4.1-mini');
      expect(
        (
          await svc.pick({
            taskId: 't',
            role: 'drafter',
            promptCode: 'special',
          })
        ).model,
      ).toBe('gemini-2.5-pro');
      // The role is passed as the fallback, never as the call's own model, so a prompt wins.
      expect(resolves[0]).toMatchObject({ fallbackModel: 'gpt-4.1-mini' });
      expect((resolves[0] as { model?: string }).model).toBeUndefined();
    });

    it("a call's own default holds only while the role has no pick", async () => {
      const none = service().svc;
      expect(
        (
          await none.pick({
            taskId: 't',
            role: 'drafter',
            codeDefault: 'gemini-2.5-flash',
          })
        ).model,
      ).toBe('gemini-2.5-flash');
      const picked = service({ stored: { drafter: 'gpt-4.1-mini' } }).svc;
      expect(
        (
          await picked.pick({
            taskId: 't',
            role: 'drafter',
            codeDefault: 'gemini-2.5-flash',
          })
        ).model,
      ).toBe('gpt-4.1-mini');
    });

    it('the backup comes from the setting, and backup: false means none', async () => {
      const { svc } = service({ stored: { backup: 'gpt-4.1-mini' } });
      expect((await svc.pick({ taskId: 't', role: 'drafter' })).backup).toBe(
        'gpt-4.1-mini',
      );
      expect(
        (await svc.pick({ taskId: 't', role: 'drafter', backup: false }))
          .backup,
      ).toBeNull();
    });

    it("a failed settings read falls back to today's models", async () => {
      const { svc } = service({ readFails: true });
      expect((await svc.pick({ taskId: 't', role: 'drafter' })).model).toBe(
        'gemini-3-flash-preview',
      );
    });

    it("without the service, pickHubModel gives today's models", async () => {
      await expect(
        pickHubModel(undefined, { taskId: 't', role: 'drafter' }),
      ).resolves.toEqual({
        model: 'gemini-3-flash-preview',
        backup: 'gemini-2.5-flash',
      });
      await expect(
        pickHubModel(null, {
          taskId: 't',
          role: 'drafter',
          codeDefault: 'gemini-2.5-flash',
        }),
      ).resolves.toEqual({ model: 'gemini-2.5-flash', backup: null });
    });
  });

  describe('the choices Settings › Models offers', () => {
    it('only active catalog models both runtimes run, from Gemini or OpenAI, with a price', async () => {
      const { svc } = service({
        catalog: [
          { model: 'gemini-2.5-flash', provider: 'google' },
          { model: 'gpt-4.1-mini', provider: 'openai' },
          { model: 'claude-sonnet-4-5', provider: 'anthropic' },
          {
            model: 'gemini-2.5-pro',
            provider: 'gemini',
            runtimes: [LlmRuntime.ALLY_BE],
          },
          { model: 'gpt-unpriced-9', provider: 'openai' },
          // 12-17: OpenRouter rows are offered when priced; Claude through OpenRouter too.
          { model: 'google/gemini-2.5-flash', provider: 'openrouter' },
          { model: 'qwen/unpriced-model', provider: 'openrouter' },
        ],
      });
      expect((await svc.choices()).map((c) => [c.model, c.provider])).toEqual([
        ['gemini-2.5-flash', 'gemini'],
        ['gpt-4.1-mini', 'openai'],
        ['google/gemini-2.5-flash', 'openrouter'],
      ]);
    });
  });

  describe('a Hub call site (the Home classifier)', () => {
    it('tries the picked model, then the backup from Settings › Models', async () => {
      const { svc } = service({
        stored: { drafter: 'gpt-4.1-mini', backup: 'gemini-2.5-pro' },
      });
      const models: string[] = [];
      const complete = jest.fn(async (req: { model: string }) => {
        models.push(req.model);
        if (models.length === 1) throw new Error('503');
        return {
          text: JSON.stringify({ label: 'idea', confidence: 0.9 }),
          model: req.model,
        };
      });
      const classifier = new LlmHubClassifier(
        { getPromptByCode: async () => 'Label: {{words}} {{labels}}' } as never,
        { complete } as never,
        undefined,
        svc,
      );
      const out = await classifier.classify(
        'composer_intent',
        'Add a dark mode',
      );
      expect(models).toEqual(['gpt-4.1-mini', 'gemini-2.5-pro']);
      expect(out.model).toBe('gemini-2.5-pro');
    });
  });
});
