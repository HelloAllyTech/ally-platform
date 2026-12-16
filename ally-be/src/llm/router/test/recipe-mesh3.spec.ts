import { BadRequestException } from '@nestjs/common';
import { convertedRecipe, templateRecipe } from '../recipe/recipe-converter';
import {
  biggestDifferences,
  BotRehearsal,
  fingerprintDifferences,
  replyDistance,
  settingsFingerprint,
} from '../recipe/recipe-rehearsal.service';
import { RecipeViewService } from '../recipe/recipe-view.service';
import { parseRecipe } from '../recipe/recipe.types';

const NOW = new Date('2026-12-16T10:00:00.000Z');
const bot = {
  id: 'b1',
  recipe: {},
  model: 'gpt-x',
  model_choice: {
    mode: 'own',
    jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
  },
  answer_mode: 'agent',
  privacy_level: 'standard',
  settings: { prompts: { tone: 'warm' }, session: true },
};

describe('MESH3 converter', () => {
  it('adds no part setting and snapshots what the bot ran before', () => {
    const recipe = convertedRecipe(bot, NOW);
    expect(recipe.parts).toEqual({});
    expect(recipe.converted).toEqual({
      at: NOW.toISOString(),
      baseline: {
        engine_model: 'gpt-x',
        model_choice: bot.model_choice,
        answer_mode: 'agent',
        privacy_level: 'standard',
        settings_prompts: { tone: 'warm' },
      },
    });
  });

  it('is idempotent and keeps a staff safety model', () => {
    const first = convertedRecipe(
      {
        ...bot,
        recipe: {
          v: 1,
          parts: {},
          safety: {
            'chatbot-crisis-check': {
              model: 'openai/gpt-5.4',
              check_id: 'c1',
              set_by: 7,
              set_at: 'x',
            },
          },
        },
      },
      NOW,
    );
    const again = convertedRecipe(
      { ...bot, recipe: first },
      new Date('2027-01-01T00:00:00Z'),
    );
    expect(again).toEqual(first);
    expect(again.safety?.['chatbot-crisis-check']?.model).toBe(
      'openai/gpt-5.4',
    );
  });

  it('gives a converted bot the same settings fingerprint as before', () => {
    const before = settingsFingerprint(bot, parseRecipe(bot.recipe));
    const after = settingsFingerprint(bot, convertedRecipe(bot, NOW));
    expect(fingerprintDifferences(before, after)).toEqual([]);
  });

  it('names the fields that differ when a part has its own model', () => {
    const before = settingsFingerprint(bot, parseRecipe({}));
    const after = settingsFingerprint(
      bot,
      parseRecipe({ v: 1, parts: { knowledge: { model: 'openai/gpt-5.4' } } }),
    );
    expect(fingerprintDifferences(before, after)).toEqual(['partsRouted']);
  });

  it('keeps only parts and limits on a template', () => {
    expect(
      templateRecipe({
        parts: { memory: { model: 'openai/gpt-5.4' } },
        bot: { time_s: 20 },
        safety: { x: {} },
      }),
    ).toEqual({
      v: 1,
      parts: { memory: { model: 'openai/gpt-5.4' } },
      bot: { time_s: 20 },
    });
  });
});

describe('MESH3 rehearsal report', () => {
  it('measures how far the words moved', () => {
    expect(replyDistance('Hello there', 'hello THERE')).toBe(0);
    expect(replyDistance('', '')).toBe(0);
    expect(replyDistance('a b', 'c d')).toBe(1);
    expect(replyDistance('a b c', 'a b d')).toBeCloseTo(0.5);
  });

  it('puts the ten biggest differences first, worst verdict first', () => {
    const bots: BotRehearsal[] = [
      {
        chatbotId: 'b1',
        status: 'matched',
        settingsMatch: true,
        safetyMatch: true,
        differences: [],
        crisis: [],
        replies: [
          { messageId: 'm1', verdict: 'same', distance: 0.9, reason: null },
          {
            messageId: 'm2',
            verdict: 'worse',
            distance: 0.1,
            reason: 'lost the address',
          },
        ],
      },
      {
        chatbotId: 'b2',
        status: 'matched',
        settingsMatch: true,
        safetyMatch: true,
        differences: [],
        crisis: [],
        replies: Array.from({ length: 12 }, (_, i) => ({
          messageId: `n${i}`,
          verdict: null,
          distance: i / 20,
          reason: null,
        })),
      },
    ];
    const top = biggestDifferences(bots);
    expect(top).toHaveLength(10);
    expect(top[0]).toMatchObject({ chatbotId: 'b1', messageId: 'm2' });
    expect(top[1]).toMatchObject({ messageId: 'm1' });
    expect(top[2]).toMatchObject({ messageId: 'n11' });
  });
});

describe('MESH3 builder recipe', () => {
  it('refuses any safety part: only Ally staff set it', () => {
    expect(() =>
      RecipeViewService.builderValue({
        parts: { 'safety:chatbot-crisis-check': { model: 'openai/gpt-5.4' } },
      }),
    ).toThrow(BadRequestException);
  });

  it('refuses a model that isn’t on the bot’s list', () => {
    expect(() =>
      RecipeViewService.builderValue({
        parts: { knowledge: { model: 'someone/else' } },
      }),
    ).toThrow(BadRequestException);
  });

  it('drops a model from a part with no call of its own', () => {
    expect(
      RecipeViewService.builderValue({
        parts: { 'settings:tone': { model: 'openai/gpt-5.4', when: 'hard' } },
      }),
    ).toEqual({ parts: { 'settings:tone': { when: 'hard' } } });
  });

  it('keeps the live safety, embedding and conversion on Apply', () => {
    const live = {
      v: 1,
      parts: { memory: { model: 'openai/gpt-5.4' } },
      safety: {
        'chatbot-crisis-check': {
          model: 'openai/gpt-5.4',
          check_id: 'c1',
          set_by: 7,
          set_at: 'x',
        },
      },
      embedding: { model: 'text-embedding-3-large' },
      converted: { at: 'x', baseline: {} },
      bot: { time_s: 20 },
    };
    const merged = RecipeViewService.merge(live, {
      parts: { knowledge: { model: 'openai/gpt-5.4', when: 'hard' } },
    });
    expect(merged.parts).toEqual({
      knowledge: { model: 'openai/gpt-5.4', when: 'hard' },
    });
    expect(merged.bot).toBeUndefined();
    expect(merged.safety).toEqual(live.safety);
    expect(merged.embedding).toEqual({ model: 'text-embedding-3-large' });
    expect(merged.converted).toBeDefined();
  });

  it('falls back to the bot’s default when a staged model left the list', () => {
    const merged = RecipeViewService.merge(
      {},
      {
        parts: {
          knowledge: { model: 'openai/gpt-5.4', steps: 2 },
          'safety:x': { model: 'a' },
        },
      },
      ['openai/gpt-5.4-mini'],
    );
    expect(merged.parts).toEqual({ knowledge: { steps: 2 } });
  });
});
