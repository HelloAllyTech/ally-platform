import {
  OPT_IN_SWITCHES,
  optInSwitchFromEnv,
} from 'src/chatbot/safety/switches';

/** MESH3's switch (`MESH_RECIPE_ENABLED`, opt-in, off). Off: no recipe is read anywhere. */
export function recipeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return optInSwitchFromEnv(OPT_IN_SWITCHES.meshRecipe, env);
}
