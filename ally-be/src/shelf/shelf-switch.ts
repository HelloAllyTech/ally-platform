import {
  OPT_IN_SWITCHES,
  optInSwitchFromEnv,
} from '../chatbot/safety/switches';
import { copilotModelsEnabled } from '../assistant-copilot/models/copilot-models';

/**
 * MESH5's four switches, each off unless set to `true`, with what each needs on (the notes'
 * switch table). One place, so routes, the Copilot and the engine agree.
 */
type Env = Record<string, string | undefined>;

export const shelfEnabled = (env: Env = process.env) =>
  optInSwitchFromEnv(OPT_IN_SWITCHES.meshShelf, env);

export const helpersEnabled = (env: Env = process.env) =>
  shelfEnabled(env) &&
  optInSwitchFromEnv(OPT_IN_SWITCHES.meshRecipe, env) &&
  optInSwitchFromEnv(OPT_IN_SWITCHES.meshHelpers, env);

// The whole of MESH4's model tools (with the recipe and the wallet), not only its switch: the
// designer's card is tested on past chats and the crisis suite through them, and a card must never
// say so when that test can't run (MESH5 browser check).
export const designerEnabled = (env: Env = process.env) =>
  shelfEnabled(env) &&
  copilotModelsEnabled(env) &&
  optInSwitchFromEnv(OPT_IN_SWITCHES.meshDesigner, env);

export const wisdomEnabled = (env: Env = process.env) =>
  optInSwitchFromEnv(OPT_IN_SWITCHES.meshWisdom, env);

/** Builders see approved suggestions only with the recipe on (they apply through its block). */
export const wisdomSuggestionsEnabled = (env: Env = process.env) =>
  wisdomEnabled(env) && optInSwitchFromEnv(OPT_IN_SWITCHES.meshRecipe, env);
