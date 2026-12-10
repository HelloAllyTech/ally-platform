import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import { practiceStepEnabled } from '../safety/switches';
import { alwaysReadIds, alwaysReadProblem } from './always-read';
import { parseSessionScript, sessionScriptProblems } from './session-script';
import { newPracticeBriefs } from './session-practice';

/**
 * SS1: the checks on a settings save that sets `session` or `alwaysRead`. A screen sends every
 * stored key back, so only a value that changed needs the switch: an assistant set up while guided
 * sessions were on keeps saving its other settings after they are turned off.
 */
export interface SessionSettingsRefusal {
  errorCode:
    | 'sessions_unavailable'
    | 'session_invalid'
    | 'always_read_invalid'
    | 'practice_unchecked';
  message: string;
  details: Record<string, unknown>;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function sessionSettingsRefusal(
  stored: ChatbotSettingsOverride | null | undefined,
  overrides: ChatbotSettingsOverride | null | undefined,
  sessionsOn: boolean,
  /**
   * Good Bots phase 5: the registry ran the owner-text check on the script's new practice
   * characters (`ConfigRegistryService.assertPracticeBriefsSafe`). Any other path is refused one.
   */
  practiceChecked = false,
): SessionSettingsRefusal | null {
  for (const key of ['session', 'alwaysRead'] as const) {
    const value = overrides?.[key];
    if (value === undefined || value === null) continue;
    if (!sessionsOn && !same(value, stored?.[key])) {
      return {
        errorCode: 'sessions_unavailable',
        message:
          key === 'session'
            ? 'Guided sessions are not switched on yet, so a session cannot be saved.'
            : 'Always-read documents are not switched on yet.',
        details: { field: key },
      };
    }
  }
  if (overrides?.session !== undefined && overrides.session !== null) {
    // Practice steps wait for their switch; a stored script sent back unchanged is not a new one.
    const problems = sessionScriptProblems(overrides.session, {
      practice:
        practiceStepEnabled() || same(overrides.session, stored?.session),
    });
    if (problems.length) {
      return {
        errorCode: 'session_invalid',
        message: problems[0].message,
        details: { field: 'session', problems },
      };
    }
    if (
      !practiceChecked &&
      newPracticeBriefs(stored?.session, overrides.session).length
    ) {
      // COPY: needs approval
      return {
        errorCode: 'practice_unchecked',
        message:
          'A practice character is checked for safety before it is saved: save it from the guided session editor or the copilot.',
        details: { field: 'session' },
      };
    }
  }
  const always = alwaysReadProblem(overrides?.alwaysRead);
  if (always) {
    return {
      errorCode: 'always_read_invalid',
      message: always,
      details: { field: 'alwaysRead' },
    };
  }
  return null;
}

/**
 * The values as stored: the script trimmed to its keys, the document ids de-duplicated. Runs after
 * `sessionSettingsRefusal`, which already held a practice step to its switch.
 */
export function normaliseSessionSettings(
  overrides: ChatbotSettingsOverride,
): ChatbotSettingsOverride {
  const next = { ...overrides };
  if (next.session) {
    next.session = parseSessionScript(next.session, { practice: true });
  }
  if (Array.isArray(next.alwaysRead))
    next.alwaysRead = alwaysReadIds(next.alwaysRead);
  return next;
}

/** Ids among `ids` that aren't documents of this assistant. */
export function notOwnDocuments(ids: string[], own: string[]): string[] {
  const mine = new Set(own);
  return ids.filter((id) => !mine.has(id));
}
