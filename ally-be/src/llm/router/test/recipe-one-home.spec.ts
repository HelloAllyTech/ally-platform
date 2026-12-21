import { BadRequestException } from '@nestjs/common';
import {
  availableConfigFields,
  configField,
} from 'src/assistant-copilot/config/config-fields';
import { builderFeatures } from 'src/assistant-copilot/config/capability-guide';
import { AssistantCopilotToolsService } from 'src/assistant-copilot/service/assistant-copilot-tools.service';
import {
  BotAiSettingsService,
  groupsFromParts,
} from '../bot-ai-settings.service';
import { parseRecipe } from '../recipe/recipe.types';
import { botParts } from '../recipe/recipe-view.service';

/**
 * MESH3-FX C (M3-3): while the recipe is on, `recipe.parts` is the one home of a part's model.
 * The MESH2 groups are worked out from it, a group write is refused, the copilot isn't offered
 * `modelChoice`, and the `recipe` schema takes only the bot's own part ids.
 */
const withEnv = async <T>(
  env: Record<string, string>,
  run: () => T | Promise<T>,
) => {
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    return await run();
  } finally {
    process.env = before;
  }
};
const BOTH = { MESH_WALLET_ENABLED: 'true', MESH_RECIPE_ENABLED: 'true' };

describe('a part model has one home while the recipe is on', () => {
  it('the copilot is offered recipe, not modelChoice; wallet alone keeps modelChoice', async () => {
    await withEnv(BOTH, () => {
      const names = availableConfigFields(builderFeatures()).map((f) => f.name);
      expect(names).toContain('recipe');
      expect(names).not.toContain('modelChoice');
    });
    await withEnv({ MESH_WALLET_ENABLED: 'true' }, () => {
      const names = availableConfigFields(builderFeatures()).map((f) => f.name);
      expect(names).toContain('modelChoice');
      expect(names).not.toContain('recipe');
    });
    expect(configField('modelChoice')?.supersededBy).toBe('recipe');
  });

  it("the recipe schema lists only the bot's part ids", async () => {
    await withEnv(BOTH, () => {
      const service = new (AssistantCopilotToolsService as any)(
        ...Array.from({ length: 10 }, () => ({})),
      ) as AssistantCopilotToolsService;
      const tool = service
        .definitions({ recipeParts: ['knowledge', 'bot'] })
        .find((t) => t.name === 'set_ai_and_costs')!;
      const changes = (tool.input_schema as any).properties.changes.properties;
      expect(changes.modelChoice).toBeUndefined();
      expect(Object.keys(changes.recipe.properties.parts.properties)).toEqual([
        'knowledge',
        'bot',
      ]);
      expect(changes.recipe.properties.parts.additionalProperties).toBe(false);
    });
  });

  it('the groups come from the parts, else the stored choice', () => {
    const recipe = parseRecipe({
      parts: { knowledge: { model: 'openai/gpt-4.1-mini', when: 'always' } },
    });
    const groups = groupsFromParts(recipe, { mode: 'standard' });
    expect(Object.values(groups)).toContain('openai/gpt-4.1-mini');
    expect(groupsFromParts(parseRecipe({}), { mode: 'standard' })).toEqual({});
  });

  it('a write to the groups is refused while the recipe is on', async () => {
    const query = jest.fn(async () => [
      { privacy_level: 'standard', model_choice: null, recipe: {} },
    ]);
    const service = new BotAiSettingsService(
      { query } as never,
      {
        routing: jest.fn(async () => null),
        ownKeyFor: jest.fn(async () => null),
        forget: jest.fn(),
      } as never,
    );
    await withEnv(BOTH, async () => {
      const view = await service.view('bot');
      expect(view.modelChoice.setBy).toBe('parts');
      await expect(
        service.set('bot', { modelChoice: { mode: 'standard' } }, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    expect(
      (query.mock.calls as unknown[][]).some(([sql]) =>
        /UPDATE/.test(String(sql)),
      ),
    ).toBe(false);
  });

  it('the view and the copilot share one part list', () => {
    const refs = botParts([{ key: 'menu' }], true).map((p) => p.ref);
    expect(refs).toEqual([
      'knowledge',
      'bot',
      'tables:menu',
      'procedures:session',
      'memory',
      'settings:translation',
      'settings:tone',
    ]);
  });
});
