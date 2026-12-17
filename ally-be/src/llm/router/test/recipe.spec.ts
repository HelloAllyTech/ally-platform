import { ROUTER_TABLE } from '../router-table.constants';
import { PrivacyLevel } from '../router.types';
import { RouteTicketService } from '../route-ticket.service';
import {
  resolveSafetyModels,
  resolveTicketParts,
  runLimits,
} from '../recipe/recipe-resolve';
import {
  jobsForPart,
  parseRecipe,
  Recipe,
  recipeIsActive,
} from '../recipe/recipe.types';
import { recipeFor, withRecipeOverride } from '../recipe/recipe.context';

const BOT = '11111111-1111-4111-8111-111111111111';

describe('MESH3 recipe', () => {
  const env = process.env.MESH_RECIPE_ENABLED;
  afterEach(() => {
    if (env === undefined) delete process.env.MESH_RECIPE_ENABLED;
    else process.env.MESH_RECIPE_ENABLED = env;
  });

  describe('parseRecipe', () => {
    it('reads `{}` (every bot before conversion) as the empty recipe', () => {
      expect(parseRecipe({})).toEqual({ v: 1, parts: {} });
      expect(recipeIsActive(parseRecipe({}))).toBe(false);
    });

    it('drops bad refs and unknown fields, and clamps limits', () => {
      const r = parseRecipe({
        parts: {
          'tables:shifts': { model: 'openai/gpt-5.4', steps: 40, when: 'x' },
          'DROP TABLE': { model: 'm' },
          memory: { nonsense: true },
        },
        bot: { time_s: 999, steps: 0 },
        extra: 1,
      });
      expect(r.parts).toEqual({
        'tables:shifts': { model: 'openai/gpt-5.4', steps: 6 },
      });
      expect(r.bot).toEqual({ time_s: 45, steps: 1 });
      expect((r as unknown as Record<string, unknown>).extra).toBeUndefined();
    });

    it('a converted-only recipe changes nothing a run does', () => {
      const r = parseRecipe({
        v: 1,
        parts: {},
        converted: { at: '2026-12-16', baseline: {} },
      });
      expect(recipeIsActive(r)).toBe(false);
    });
  });

  describe('parts and jobs', () => {
    it('no part reaches a crisis, safety or builder-side job', () => {
      const unreachable = ROUTER_TABLE.filter(
        (job) =>
          job.crisis ||
          job.safety ||
          job.id.startsWith('assistant-copilot') ||
          job.id.startsWith('onboarding'),
      ).map((job) => job.id);
      for (const ref of [
        'bot',
        'knowledge',
        'tables:x',
        'procedures:session',
        'sentences:y',
        'memory',
        'settings:translation',
        'settings:tone',
        'safety',
        'checks:reply',
      ]) {
        for (const job of jobsForPart(ref))
          expect(unreachable).not.toContain(job);
      }
    });

    it('tone and owner rules have no call to route', () => {
      expect(jobsForPart('settings:tone')).toEqual([]);
      expect(jobsForPart('sentences:stop_after_two')).toEqual([]);
    });
  });

  describe('resolveTicketParts', () => {
    const recipe: Recipe = {
      v: 1,
      parts: {
        'tables:shifts': { model: 'anthropic/claude-sonnet-5.5' },
        memory: { model: 'openai/gpt-5.4-mini', when: 'hard' },
        'settings:translation': { model: 'openai/gpt-5.4' },
        'settings:tone': { model: 'openai/gpt-5.4' },
        'procedures:session': { steps: 2 },
      },
    };

    it('carries only parts with a model, a routed job and a usable model', () => {
      const parts = resolveTicketParts({
        recipe,
        routedJobs: ['whatsapp-agent-step', 'chatbot-memory-check'],
        usable: (m) => m !== 'openai/gpt-5.4',
      });
      expect(parts).toEqual({
        'tables:shifts': {
          model: 'anthropic/claude-sonnet-5.5',
          when: 'always',
        },
        memory: { model: 'openai/gpt-5.4-mini', when: 'hard' },
      });
    });

    it('with nothing routed, carries nothing', () => {
      expect(
        resolveTicketParts({ recipe, routedJobs: [], usable: () => true }),
      ).toEqual({});
    });
  });

  describe('resolveSafetyModels', () => {
    const recipe: Recipe = {
      v: 1,
      parts: {},
      safety: {
        'whatsapp-crisis-classify': {
          model: 'openai/gpt-5.4',
          check_id: 'passed-1',
          set_by: 1,
          set_at: 'x',
        },
        'output-screen': {
          model: 'openai/gpt-5.4',
          check_id: 'not-passed',
          set_by: 1,
          set_at: 'x',
        },
        'whatsapp-agent-step': {
          model: 'openai/gpt-5.4',
          check_id: 'passed-1',
          set_by: 1,
          set_at: 'x',
        },
      },
    };

    it('only safety jobs, only with a passed and applied check', () => {
      expect(
        resolveSafetyModels(recipe, new Set(['passed-1']), () => true),
      ).toEqual({ 'whatsapp-crisis-classify': 'openai/gpt-5.4' });
    });

    it('nothing passed: Ally’s models stay', () => {
      expect(resolveSafetyModels(recipe, new Set(), () => true)).toEqual({});
    });
  });

  describe('runLimits', () => {
    it('the time limit lowers the channel cap and never raises it', () => {
      const r = parseRecipe({ bot: { time_s: 40 } });
      expect(runLimits(r, 38)?.reply_time_s).toBe(38);
      expect(runLimits(r, 45)?.reply_time_s).toBe(40);
      expect(runLimits(parseRecipe({ bot: { time_s: 9 } }), 45)).toEqual({
        reply_time_s: 9,
      });
    });

    it('collects part step limits', () => {
      expect(
        runLimits(parseRecipe({ parts: { 'tables:slots': { steps: 1 } } }), 45),
      ).toEqual({ parts: { 'tables:slots': 1 } });
    });

    it('an empty recipe sets no limit', () => {
      expect(runLimits(parseRecipe({}), 45)).toBeNull();
    });
  });

  describe('recipeFor', () => {
    it('reads nothing while the switch is off', () => {
      delete process.env.MESH_RECIPE_ENABLED;
      expect(
        recipeFor({ id: BOT, recipe: { bot: { time_s: 10 } } }),
      ).toBeNull();
    });

    it('reads the bot’s own, or the override for this request', () => {
      process.env.MESH_RECIPE_ENABLED = 'true';
      expect(
        recipeFor({ id: BOT, recipe: { bot: { time_s: 10 } } })?.bot,
      ).toEqual({ time_s: 10 });
      const held: Recipe = { v: 1, parts: {}, bot: { time_s: 20 } };
      withRecipeOverride({ chatbotId: BOT, recipe: held }, () => {
        expect(recipeFor({ id: BOT, recipe: {} })?.bot).toEqual({
          time_s: 20,
        });
        expect(recipeFor({ id: 'other', recipe: {} })?.bot).toBeUndefined();
      });
    });
  });

  describe('route ticket', () => {
    const build = (recipe?: Recipe, passed: string[] = []) =>
      new RouteTicketService({
        enabled: () => true,
        routing: async () => ({
          routerEnabled: true,
          jobsOn: new Set(['whatsapp-agent-step', 'whatsapp-crisis-classify']),
          sendAllDirect: false,
          unavailable: {
            expired: new Set(['openai/gpt-6-luna']),
            noStrictProvider: new Set(),
          },
        }),
        bot: jest.fn(async () => ({
          chatbotId: BOT,
          accountId: 3,
          privacy: PrivacyLevel.STANDARD,
          modelChoice: { mode: 'standard' },
          language: 'en',
          template: null,
          recipe,
          passedSafetyChecks: new Set(passed),
        })),
      } as any);

    it('a bot with no recipe gets MESH2’s ticket', async () => {
      process.env.MESH_RECIPE_ENABLED = 'true';
      const t = await build(parseRecipe({})).ticket(BOT);
      expect(t?.parts).toBeUndefined();
      expect(t?.safety).toBeUndefined();
    });

    it('carries part models from the allowlist only, never an expired one', async () => {
      process.env.MESH_RECIPE_ENABLED = 'true';
      const t = await build(
        parseRecipe({
          parts: {
            'tables:shifts': { model: 'anthropic/claude-sonnet-5.5' },
            bot: { model: 'openai/gpt-6-luna' },
            knowledge: { model: 'someone/unlisted-model' },
          },
        }),
      ).ticket(BOT);
      expect(t?.parts).toEqual({
        'tables:shifts': {
          model: 'anthropic/claude-sonnet-5.5',
          when: 'always',
        },
      });
    });

    it('a safety model only with a passed check', async () => {
      process.env.MESH_RECIPE_ENABLED = 'true';
      const recipe = parseRecipe({
        safety: {
          'whatsapp-crisis-classify': {
            model: 'openai/gpt-5.4',
            check_id: 'c1',
            set_by: 1,
            set_at: 'x',
          },
        },
      });
      expect((await build(recipe).ticket(BOT))?.safety).toBeUndefined();
      expect((await build(recipe, ['c1']).ticket(BOT))?.safety).toEqual({
        'whatsapp-crisis-classify': 'openai/gpt-5.4',
      });
    });

    it('the guarded path’s candidate, inside its override only', async () => {
      process.env.MESH_RECIPE_ENABLED = 'true';
      const service = build(parseRecipe({}));
      const t = await withRecipeOverride(
        {
          chatbotId: BOT,
          recipe: parseRecipe({}),
          candidateSafety: {
            'whatsapp-crisis-classify': 'openai/gpt-5.4',
            'whatsapp-agent-step': 'openai/gpt-5.4',
          },
        },
        () => service.ticket(BOT),
      );
      expect(t?.safety).toEqual({
        'whatsapp-crisis-classify': 'openai/gpt-5.4',
      });
      expect((await service.ticket(BOT))?.safety).toBeUndefined();
    });
  });
});
