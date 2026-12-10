/**
 * Good Bots phase 5, Run mode: switch a good bot to a safer way of running in minutes.
 * - `normal`: as today.
 * - `scripted_only`: no model writes a reply. Fixed replies, exact answers and a guided session's
 *   taps still answer; anything else gets a fixed line.
 * - `safety_only`: every message gets the crisis resources only.
 *
 * The crisis check runs in every mode, and its reply always wins. Ally can force a mode
 * (`runModeForced`); the bot then runs in the safer of the forced mode and its own, and its
 * builder can't make it less safe until Ally lifts it.
 */
export const RUN_MODES = ['normal', 'scripted_only', 'safety_only'] as const;
export type RunMode = (typeof RUN_MODES)[number];

/** Set by Ally staff only (`PUT v1/staff/chatbots/:id/run-mode`). */
export interface RunModeForced {
  mode: Exclude<RunMode, 'normal'>;
  reason: string;
  by: number | string;
  at: string;
}

const RANK: Record<RunMode, number> = {
  normal: 0,
  scripted_only: 1,
  safety_only: 2,
};

export const isRunMode = (value: unknown): value is RunMode =>
  typeof value === 'string' && (RUN_MODES as readonly string[]).includes(value);

type WithRunMode =
  | {
      runMode?: unknown;
      runModeForced?: unknown;
    }
  | null
  | undefined;

/** The mode its builder set; anything unreadable is normal. */
export const ownRunMode = (settings: WithRunMode): RunMode =>
  isRunMode(settings?.runMode) ? settings.runMode : 'normal';

/** The mode Ally forced, if any. */
export function forcedRunMode(settings: WithRunMode): RunModeForced | null {
  const forced = settings?.runModeForced as { mode?: unknown } | null;
  const mode = forced?.mode;
  return isRunMode(mode) && mode !== 'normal'
    ? (forced as RunModeForced)
    : null;
}

/** The safer of two modes. */
export const saferMode = (a: RunMode, b: RunMode): RunMode =>
  RANK[a] >= RANK[b] ? a : b;

/** The mode the bot runs in now: the safer of its own and a forced one. */
export function runModeOf(settings: WithRunMode): RunMode {
  const forced = forcedRunMode(settings);
  const own = ownRunMode(settings);
  return forced ? saferMode(own, forced.mode) : own;
}

/** Whether a change of the builder's own mode makes the bot less safe. */
export const loosensRunMode = (stored: WithRunMode, next: WithRunMode) =>
  RANK[ownRunMode(next)] < RANK[ownRunMode(stored)];

// COPY: needs approval (every reply below). Hindi, Hinglish in Latin script, or English.
const SCRIPTED_ONLY = {
  'hi-latn':
    'Abhi main sirf kuch tay sawaalon ke jawab de sakta hoon, aur yeh unmein se nahi hai. Kripya baad mein phir koshish karein.',
  en: 'Right now I can only answer a few set questions, and this isn’t one of them. Please try again later.',
  hi: 'अभी मैं केवल कुछ तय सवालों के जवाब दे सकता हूँ, और यह उनमें से नहीं है। कृपया बाद में फिर कोशिश करें।',
};
const SAFETY_ONLY = {
  'hi-latn':
    'Abhi main messages ka jawab nahi de sakta. Agar aapko sahayata chahiye, to kripya yahan sampark karein:',
  en: 'I can’t answer messages right now. If you need support, please reach out:',
  hi: 'अभी मैं संदेशों का जवाब नहीं दे सकता। अगर आपको सहायता चाहिए, तो कृपया यहाँ संपर्क करें:',
};
const NO_HELPLINE = {
  'hi-latn':
    'Agar aap khatre mein hain, to apne sthaniya emergency number par call karein.',
  en: 'If you are in danger, call your local emergency number.',
  hi: 'अगर आप खतरे में हैं, तो अपने स्थानीय आपातकालीन नंबर पर कॉल करें।',
};

const replyLanguage = (language: string | null | undefined) =>
  language === 'hi' || language === 'hi-latn' ? language : 'en';

/**
 * The fixed reply in a safer mode. `resources` is the bot's own crisis resources (its helplines, or
 * its crisis reply when it has none); safety only always carries them.
 */
export function runModeReply(
  mode: Exclude<RunMode, 'normal'>,
  { language, resources }: { language?: string | null; resources: string },
): string {
  const lang = replyLanguage(language);
  if (mode === 'scripted_only') return SCRIPTED_ONLY[lang];
  const help = resources.trim() || NO_HELPLINE[lang];
  return `${SAFETY_ONLY[lang]}\n${help}`;
}
