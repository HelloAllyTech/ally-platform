import { PlatformSwitchesController } from '../recipe/platform-switches.controller';
import {
  partPickReason,
  partWaitsFor,
  resolvePartModel,
} from '../recipe/recipe-resolve';
import { jobsForPart } from '../recipe/recipe.types';
import { parseRecipe } from '../recipe/recipe.types';

/**
 * MESH3-FX D: the server decides and the screens show it. The switches come from one endpoint;
 * a part's model says where it came from; a picker that can't be used says why.
 */
describe('the server decides (MESH3-FX D)', () => {
  const ally = (job: string) => `ally-model-for-${job}`;

  it('names the step a part model resolved from: part, bot, then Ally', () => {
    const own = parseRecipe({
      parts: { knowledge: { model: 'openai/gpt-5.4' } },
    });
    expect(resolvePartModel('knowledge', own, undefined, ally)).toEqual({
      model: 'openai/gpt-5.4',
      source: 'part',
    });
    const empty = parseRecipe({});
    const translation = resolvePartModel(
      'settings:translation',
      empty,
      undefined,
      ally,
    );
    // Languages falls through to Ally's model: never "the bot's default".
    expect(translation.source).toBe('ally');
    expect(translation.model).toMatch(/^ally-model-for-/);
  });

  it('says why a part model can’t be chosen', () => {
    expect(
      partPickReason('knowledge', { routerEnabled: true, jobsOn: new Set() }),
    ).toBe('not_routed');
  });

  it('FX17 D5: with the router off a part model is chosen and saved, and waits for routing', () => {
    const off = {
      routerEnabled: false,
      jobsOn: new Set(jobsForPart('knowledge')),
    };
    // The router being off is never a reason it can't be chosen.
    expect(partPickReason('knowledge', off)).toBeNull();
    expect(partWaitsFor(off)).toBe('routing');
    expect(partWaitsFor({ routerEnabled: true })).toBeNull();
    // FX20 G7 (T20-10): router on, but the part's job not routed: it still waits, and says so.
    expect(
      partWaitsFor(
        { routerEnabled: true, jobsOn: new Set<string>() },
        'knowledge',
      ),
    ).toBe('routing');
    expect(
      partWaitsFor(
        { routerEnabled: true, jobsOn: new Set(['whatsapp-agent-step']) },
        'knowledge',
      ),
    ).toBeNull();
  });

  it('reports the switches from the environment and the router state', async () => {
    const before = { ...process.env };
    process.env.MESH_RECIPE_ENABLED = 'true';
    delete process.env.MESH_WALLET_ENABLED;
    try {
      const controller = new PlatformSwitchesController({
        routing: jest.fn(async () => ({ routerEnabled: false })),
      } as never);
      expect(await controller.switches()).toEqual({
        recipe: true,
        wallet: false,
        router: false,
        copilotModels: false,
        shelf: false,
        helpers: false,
        designer: false,
        wisdom: false,
      });
    } finally {
      process.env = before;
    }
  });
});
