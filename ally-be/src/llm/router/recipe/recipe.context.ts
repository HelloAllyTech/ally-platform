import { AsyncLocalStorage } from 'async_hooks';
import { recipeEnabled } from './recipe-switch';
import { parseRecipe, Recipe } from './recipe.types';

/**
 * MESH3: a recipe held outside the bot's row for one request: the working copy's recipe in a change
 * card's before-and-after test, the converted copy in the dress rehearsal, a candidate safety model in
 * the guarded path's crisis suite. Set only by those services; live traffic never sets it. Inside it,
 * the route ticket and the run's limits read this recipe instead of `chatbots.recipe`.
 */
export interface RecipeOverride {
  chatbotId: string;
  recipe: Recipe;
  /** The guarded path only: safety models to test, by safety job id (no check row yet). */
  candidateSafety?: Record<string, string>;
}

const storage = new AsyncLocalStorage<RecipeOverride>();

export const currentRecipeOverride = (
  chatbotId: string | null | undefined,
): RecipeOverride | undefined => {
  const held = storage.getStore();
  return held && chatbotId && held.chatbotId === chatbotId ? held : undefined;
};

export const withRecipeOverride = <T>(held: RecipeOverride, fn: () => T): T =>
  storage.run(held, fn);

/**
 * The recipe a run of this bot obeys: the override for this request, else the bot's own. Null while
 * the switch is off, so nothing changes.
 */
export function recipeFor(chatbot: {
  id: string;
  recipe?: unknown;
}): Recipe | null {
  if (!recipeEnabled()) return null;
  return (
    currentRecipeOverride(chatbot.id)?.recipe ?? parseRecipe(chatbot.recipe)
  );
}
