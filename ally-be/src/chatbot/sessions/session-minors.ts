import type { ListToolDefinition } from '../agent-tools/list-tools';
import { safetySettingsOf } from '../safety/safety-settings';
import type { ChatbotSettingsOverride } from '../type/chatbot.type';

/**
 * SS1 S7: a session assistant whose audience includes people under 18 never takes contact details.
 * Every tool that would (a create on a list with a phone, email or WhatsApp field, or one that
 * passes the person on to the team with their details) is left out of its runs. Other assistants,
 * and session assistants for adults, keep every tool they have.
 */
const CONTACT_FIELD = /phone|mobile|whats\s*app|e-?mail/i;

export function minorsSessionOnly(
  purpose: string | null | undefined,
  stored: ChatbotSettingsOverride | null | undefined,
  sessionsOn: boolean,
): boolean {
  return (
    sessionsOn &&
    purpose === 'session' &&
    safetySettingsOf(stored as never).audienceAge === 'includes_minors'
  );
}

export interface SessionConsent {
  by: string;
  at: string;
  byUserId: number | null;
}

/**
 * SS1 S7: an owner's confirmation, at go-live, that the consent arrangements for people under 18
 * using the session are in place (`settings.sessionConsent`), or null when there is none.
 */
export function sessionConsentOf(settings: unknown): SessionConsent | null {
  const raw = (settings as { sessionConsent?: unknown } | null | undefined)
    ?.sessionConsent as Partial<SessionConsent> | null | undefined;
  if (!raw || typeof raw !== 'object') return null;
  const by = typeof raw.by === 'string' ? raw.by.trim() : '';
  const at = typeof raw.at === 'string' ? raw.at.trim() : '';
  if (!by || !at) return null;
  return {
    by,
    at,
    byUserId: typeof raw.byUserId === 'number' ? raw.byUserId : null,
  };
}

/** Whether a list tool takes a person's contact details. */
export function takesContactDetails(def: ListToolDefinition): boolean {
  if (def.kind !== 'create') return false;
  if (def.takes_details || def.passes_on) return true;
  return Object.entries(def.input_schema?.properties ?? {}).some(
    ([name, property]) =>
      CONTACT_FIELD.test(name) ||
      CONTACT_FIELD.test(
        String((property as { description?: unknown }).description ?? ''),
      ) ||
      (property as { format?: unknown }).format === 'email',
  );
}

/** The list tools a minors' session assistant keeps: none that take contact details. */
export function withoutContactTools(
  defs: ListToolDefinition[],
): ListToolDefinition[] {
  return defs.filter((def) => !takesContactDetails(def));
}
