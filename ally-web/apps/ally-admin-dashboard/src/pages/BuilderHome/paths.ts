import { ROUTES } from "@constants";

/**
 * The builder's home on its Manage your bots tab. The bare `ROUTES.WHATSAPP_BOT` opens Create new
 * bot, so every "back to my bots" link goes here. Resolved when called, not at import, so a test
 * that mocks `@constants` wholesale still loads this file.
 */
export const manageBotsPath = (view?: "archived"): string =>
  `${ROUTES.WHATSAPP_BOT}?tab=bots${view ? `&view=${view}` : ""}`;
