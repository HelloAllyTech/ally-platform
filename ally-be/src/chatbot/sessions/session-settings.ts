import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import { practiceStepEnabled } from '../safety/switches';
import { alwaysReadIds, alwaysReadProblem } from './always-read';
import { parseSessionScript, sessionScriptProblems } from './session-script';
import { newPracticeBriefs } from './session-practice';
import {
  libraryWithSession,
  parseSessionLibrary,
  sessionLibraryProblems,
} from './session-library';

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
    | 'practice_unchecked'
    | 'session_library_invalid';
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
  for (const key of ['session', 'alwaysRead', 'sessionLibrary'] as const) {
    const value = overrides?.[key];
    if (value === undefined || value === null) continue;
    if (!sessionsOn && !same(value, stored?.[key])) {
      return {
        errorCode: 'sessions_unavailable',
        message:
          key === 'alwaysRead'
            ? 'Always-read documents are not switched on yet.'
            : 'Guided sessions are not switched on yet, so a session cannot be saved.',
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
  // Good Bots phase 5: the session library, each script by SS1's own rules, checked when it
  // changes. A screen sends the stored one back with every save, so a library saved under older
  // rules never blocks the rest, and clearing the bot's own session later is never refused for it
  // (an entry for it is then left out when the menu is read).
  const library = overrides?.sessionLibrary;
  if (
    library !== undefined &&
    library !== null &&
    !same(library, stored?.sessionLibrary)
  ) {
    const problems = [
      ...sessionLibraryProblems(library),
      ...libraryWithSession(
        library,
        overrides?.session !== undefined ? overrides.session : stored?.session,
      ),
    ];
    if (problems.length) {
      return {
        errorCode: 'session_library_invalid',
        message: problems[0].message,
        details: { field: 'sessionLibrary', problems },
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
  // A library saved under older rules is kept as it was stored (it was not checked again).
  if (
    next.sessionLibrary &&
    !sessionLibraryProblems(next.sessionLibrary).length
  ) {
    next.sessionLibrary = parseSessionLibrary(next.sessionLibrary);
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
