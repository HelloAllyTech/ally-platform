import { PERMISSIONS } from './permissions.constants';

/**
 * FX20 C1 (T20-4): the permissions the bot-draft routes ask for (`EDIT` in
 * `bot-draft.controller.ts`), shared with `ChatbotAccessService.canCreate` so the "Create new bot"
 * button reads exactly what `POST /v1/bot-drafts` checks.
 */
export const CREATE_BOT_PERMISSIONS: readonly string[] = [
  PERMISSIONS.EDIT_WHATSAPP_BOT,
];
