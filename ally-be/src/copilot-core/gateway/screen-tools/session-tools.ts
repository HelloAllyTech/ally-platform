import { sessionsEnabled } from 'src/chatbot/safety/switches';
import { sessionScriptProblems } from 'src/chatbot/sessions/session-script';
import { objectOf } from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J18): check_session, a look. Every problem with a guided session's
 * script, by the same checks as saving it (`sessionScriptProblems`), nothing saved. The script
 * itself is the `session` field (`set_field`), which runs the same checks on its card; consent
 * and sign-off are the owner's own clinical steps.
 */
export function checkSession(
  args: Record<string, any>,
): Record<string, unknown> {
  if (!sessionsEnabled()) {
    return {
      refused: 'Guided sessions are not on for this bot.',
      code: 'refused',
    };
  }
  const script = objectOf(args.value ?? args.session ?? args.text);
  if (!script) {
    return {
      can_save: false,
      problems: ['Give the session: a title, a language and its steps.'],
    };
  }
  const problems = sessionScriptProblems(script);
  return {
    can_save: problems.length === 0,
    problems: problems.map((p) => p.message),
  };
}
