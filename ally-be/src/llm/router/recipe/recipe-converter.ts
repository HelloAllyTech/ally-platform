import { parseRecipe, Recipe, RecipeBaseline } from './recipe.types';

/** The columns the converter reads from a bot (all as stored). */
export interface ConverterBot {
  id: string;
  recipe: unknown;
  model?: unknown;
  model_choice?: unknown;
  answer_mode?: string | null;
  privacy_level?: string | null;
  settings?: unknown;
}

/**
 * MESH3: the converter. A bot's recipe that does exactly what the bot does today: no part setting
 * (every part "Uses the bot's default", which is MESH2's `model_choice`, then Ally's), and a snapshot
 * of what it ran before, for rollback and the rehearsal. Idempotent: a converted bot keeps its first
 * snapshot, and any setting already there (a staff safety model) is kept.
 */
export function convertedRecipe(bot: ConverterBot, now: Date): Recipe {
  const current = parseRecipe(bot.recipe);
  if (current.converted) return current;
  const settings = (bot.settings ?? {}) as Record<string, unknown>;
  const baseline: RecipeBaseline = {
    engine_model: bot.model ?? null,
    model_choice: bot.model_choice ?? null,
    answer_mode: bot.answer_mode ?? null,
    privacy_level: bot.privacy_level ?? null,
    settings_prompts: settings.prompts ?? null,
  };
  return {
    ...current,
    v: 1,
    parts: current.parts,
    converted: { at: now.toISOString(), baseline },
  };
}

/** A template's recipe: the same map, empty until its author sets a part. */
export function templateRecipe(raw: unknown): Recipe {
  const current = parseRecipe(raw);
  return {
    v: 1,
    parts: current.parts,
    ...(current.bot ? { bot: current.bot } : {}),
  };
}
