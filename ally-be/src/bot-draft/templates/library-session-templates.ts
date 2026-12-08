import { sessionsEnabled } from '../../chatbot/safety/switches';
import {
  SESSION_TEMPLATE_VERSION,
  sessionVersionOf,
  withSessionTemplates,
} from '../../chatbot/templates/session-templates';
import { TEMPLATES } from '../../chatbot/templates/templates';
import { SafetyPackId } from '../enum/bot-draft.enum';
import {
  LIBRARY_TEMPLATES,
  libraryTemplateById,
  type LibraryTemplate,
  SSI_RULES,
  SSI_TALK,
  ssiAbout,
  ssiGettingHelp,
} from './library-templates';

/**
 * SS1 templates v3, library side: each single-session library template as a guided session, and
 * Loneliness. Served only while `ASSISTANT_SESSIONS_ENABLED` is on.
 *
 * The step-by-step guide document goes: the session script is the guide now (the owner edits it in
 * Settings, under Guided session), and two copies of the steps would disagree. What's left, About
 * this session and Getting help, is read on every answer, so the assistant can always say what the
 * session is and where to get help. The persona's instructions are the session version's.
 */

/** Documents that only described the steps, which the script now holds. */
export const STEP_GUIDE = /^(Session guide|Preparation guide)\b/;

/** The session version of a library template, or null when its base has none. */
export function librarySessionVersionOf(
  template: LibraryTemplate,
): LibraryTemplate | null {
  const base = TEMPLATES.find((t) => t.id === template.base);
  const session = base ? sessionVersionOf(base) : null;
  if (!session) return null;
  const documents = template.documents.filter((d) => !STEP_GUIDE.test(d.title));
  return {
    ...template,
    version: SESSION_TEMPLATE_VERSION,
    persona: { ...template.persona, instructions: session.instructions },
    documents,
    alwaysRead: documents.slice(0, 3).map((d) => d.title),
  };
}

/** The ninth library template, new in v3: Feeling less lonely. */
function lonelinessLibraryTemplate(): LibraryTemplate {
  const base = withSessionTemplates(TEMPLATES).find(
    (t) => t.id === 'ssi_loneliness',
  )!;
  const documents = [
    ssiAbout({
      title: 'Feeling less lonely',
      what: 'It is about three ways to feel more connected: regular contact, questioning the thoughts that hold us back, and one small communication skill. You leave with a plan to contact one real person this week.',
      forWhom:
        'Adults who feel lonely and want something they can try now. [Who you offer it to, such as students far from home or people new to the city.]',
      evidence:
        'It is built on a short single-session programme for loneliness tested with adults online. In that study an 8-minute version eased loneliness over the following weeks, a little more than a longer version did. The study was small and needs repeating.',
    }),
    ssiGettingHelp({ talk: SSI_TALK }),
  ];
  return {
    id: 'lib-ssi-loneliness',
    version: SESSION_TEMPLATE_VERSION,
    base: 'ssi_loneliness',
    name: 'Feeling less lonely',
    oneLiner:
      'An 8-minute guided session: three ways to feel more connected, and a plan to contact one real person.',
    for: 'NGOs, colleges, workplaces and community groups: adults who feel lonely and want something to try now.',
    pack: SafetyPackId.MENTAL_HEALTH,
    persona: {
      greeting:
        "Hello, I'm an automated assistant from {name}. I can take you through Feeling less lonely, a short self-help session of about 8 minutes. It isn't therapy, and you can skip any question or stop at any time. Shall we start?",
      tone: 'warm',
      instructions: base.instructions,
    },
    rules: SSI_RULES,
    languages: ['en', 'hi'],
    suggestedQuestions: [
      'Start the session',
      'How long does it take?',
      'Is this therapy?',
      'Can I talk to a person?',
    ],
    declineText:
      "I can't help with that here. This is a short self-help session and I'm not a counsellor, but I can tell you who you can talk to.",
    documents,
    alwaysRead: documents.map((d) => d.title),
  };
}

/** The library as served: v1 with guided sessions off; session versions and Loneliness with it on. */
export function servedLibraryTemplates(): LibraryTemplate[] {
  if (!sessionsEnabled()) return LIBRARY_TEMPLATES;
  const served = LIBRARY_TEMPLATES.map((t) => librarySessionVersionOf(t) ?? t);
  const at = served.findIndex((t) => t.id === 'lib-ssi-reaching-out');
  served.splice(
    at >= 0 ? at + 1 : served.length,
    0,
    lonelinessLibraryTemplate(),
  );
  return served;
}

export function servedLibraryTemplateById(
  id: string,
): LibraryTemplate | undefined {
  return sessionsEnabled()
    ? servedLibraryTemplates().find((t) => t.id === id)
    : libraryTemplateById(id);
}
