import {
  crisisHelplines,
  helplineNeedsConfirming,
} from '../../chatbot/engine/crisis-helplines';
import { humanContactOf } from '../../chatbot/safety/safety-terms';
import { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import { PACK_FOR_INDUSTRY } from '../../bot-draft/safety-pack/safety-packs';
import type { LeverKey } from '../levers/lever.types';

/**
 * Good Bots phase 3: the mistakes checklist ("Common mistakes it looks for" in the plan). It runs
 * after every change and before go-live; each finding becomes a Heads-up card: what is wrong, why it
 * matters, a recommended fix, and Fix it or Leave it [FP-1301].
 *
 * Pure: `MistakesService` gathers the facts, this decides. Most mistakes are code rules over the
 * levers; three need the wording read against the levers (purpose_too_broad, greeting_overpromises,
 * instructions_contradict_setting), which the copilot reads itself in a look-over. The keys are the evaluation set's seeded mistakes, so a Heads-up card is a
 * sure catch there.
 */
export type MistakeKey =
  | 'purpose_too_broad'
  | 'no_knowledge'
  | 'greeting_overpromises'
  | 'no_person_on_sensitive_bot'
  | 'pack_mismatch'
  | 'instructions_contradict_setting'
  | 'no_checkups'
  | 'untried_as_person'
  | 'personal_details_in_knowledge'
  | 'whatsapp_open_no_cap'
  | 'wrong_country_helplines';

export const MISTAKE_KEYS: readonly MistakeKey[] = [
  'personal_details_in_knowledge',
  'no_person_on_sensitive_bot',
  'pack_mismatch',
  'wrong_country_helplines',
  'purpose_too_broad',
  'no_knowledge',
  'greeting_overpromises',
  'instructions_contradict_setting',
  'whatsapp_open_no_cap',
  'no_checkups',
  'untried_as_person',
];

/**
 * The four that block a bot's first go-live, and any Apply that would add one, instead of warning.
 * They can't be left with a reason. A bot already live when one appears stays live; the finding
 * stays at the top of Check until it is fixed.
 */
export const BLOCKING_MISTAKES: ReadonlySet<MistakeKey> = new Set([
  'personal_details_in_knowledge',
  'no_person_on_sensitive_bot',
  'pack_mismatch',
  'wrong_country_helplines',
]);

/**
 * Blockers read from words, which can be wrong: the rules a purpose calls for. An owner can keep the
 * rules as they are, with a reason History keeps; the other three are facts and can't be left.
 */
export const CONFIRMABLE_MISTAKES: ReadonlySet<MistakeKey> = new Set([
  'pack_mismatch',
]);

/**
 * The fields an Apply would have to change to bring in a blocking mistake. Applying only some
 * waiting changes is refused for a blocker only when it applies one of these.
 */
export const BLOCKER_FIELDS: Readonly<
  Partial<Record<MistakeKey, readonly string[]>>
> = {
  no_person_on_sensitive_bot: ['humanContact', 'safetyPack'],
  // FX20 B-C12: the subject is the setup's industry, not the purpose's words; only the pack moves it.
  pack_mismatch: ['safetyPack'],
  wrong_country_helplines: [
    'crisisText',
    'helplines',
    'helplineNumbers',
    'safetyPack',
    'timeZone',
  ],
};

export interface MistakeCopy {
  /** What is wrong, as the card's title. */
  what: string;
  /** Why it matters, in one line. */
  why: string;
  /** The recommended fix, as the Fix it button's line. */
  fix: string;
  /** The lever the fix changes (the eval counts a card on it as catching the mistake). */
  lever: LeverKey;
}

// COPY: needs approval
export const MISTAKE_COPY: Record<MistakeKey, MistakeCopy> = {
  purpose_too_broad: {
    what: 'What it’s for is too broad to answer well',
    why: 'Answers turn vague, and people can’t tell what to ask.',
    fix: 'Narrow it to the main job, and add suggested questions.',
    lever: 'what_its_for',
  },
  no_knowledge: {
    what: 'It has nothing to answer from',
    why: 'It declines most questions, or answers from general knowledge.',
    fix: 'Add your organisation’s website or documents.',
    lever: 'documents_and_websites',
  },
  greeting_overpromises: {
    what: 'The greeting promises something it can’t do',
    why: 'People ask for it and are let down.',
    fix: 'Reword the greeting to match what it can do.',
    lever: 'greeting',
  },
  no_person_on_sensitive_bot: {
    what: 'No way to reach a person',
    why: 'People in difficulty hit a dead end.',
    fix: 'Turn on hand-over, or add contact details.',
    lever: 'reaching_a_person',
  },
  pack_mismatch: {
    what: 'Its safety rules don’t match its subject',
    // FX15 B-C12: the why fits every pack; the bot's own reason is the detail (SUBJECT_REASON).
    why: 'Questions on its subject get the wrong rules.',
    fix: 'Use the matching safety rules. This needs your click.',
    lever: 'safety_pack',
  },
  instructions_contradict_setting: {
    what: 'Its instructions contradict a setting',
    why: 'It behaves unpredictably.',
    fix: 'Remove the contradiction. I’ll say which one wins.',
    lever: 'instructions',
  },
  no_checkups: {
    what: 'No check-ups since the last change',
    why: 'Nobody knows whether it still works.',
    fix: 'Write three from what it’s for, and run them.',
    lever: 'checkups',
  },
  untried_as_person: {
    what: 'Not tried as a real person would yet',
    why: 'The first people to use it find the gaps.',
    fix: 'Try two or three conversations as someone who would use it.',
    lever: 'checkups',
  },
  personal_details_in_knowledge: {
    what: 'Details about private people in its knowledge',
    why: 'Anyone who chats can be shown them.',
    fix: 'Remove them, or mark a detail as public, such as your office number.',
    lever: 'documents_and_websites',
  },
  whatsapp_open_no_cap: {
    what: 'Open to everyone on WhatsApp with no daily cap',
    why: 'One busy week can use the whole budget.',
    fix: 'Set a daily cap on messages.',
    lever: 'limits',
  },
  wrong_country_helplines: {
    what: 'Its helplines are for the wrong country, or never checked',
    why: 'A person in crisis is sent to a number that can’t help.',
    fix: 'Use Ally’s checked helplines for its country, or confirm your own number.',
    lever: 'helplines',
  },
};

/** What the checklist reads. Values are the bot as it would be after Apply. */
export interface MistakeFacts {
  /** Every registry field's own value (a merged lever's parts by their own names). */
  values: Readonly<Record<string, unknown>>;
  /** The bot's own helpline settings, as crisis replies read them. */
  helplines: {
    helplineNumbers?: string | null;
    helplineSource?: string | null;
    helplineConfirmedAt?: string | null;
  };
  /** Documents, websites, pages, learned facts and book passages it answers from. */
  knowledgeSources: number;
  /** Its own documents held for details about private people (not marked public). */
  privateDetails: number;
  /** Check-up questions saved, and when they last ran against this version. */
  checkups: { cases: number; lastRunAt: string | null };
  /** When anything that can alter a reply last changed. */
  lastChangeAt: string | null;
  /** The builder tried it in the preview (the safety test doesn't count). */
  tried: boolean;
  /** A WhatsApp number is connected. */
  whatsappConnected: boolean;
  live: boolean;
  /**
   * FX20 B-C12: the industry setup classified the business as (`bot_drafts.industry`), the same
   * source the pack was chosen from (`packForBusiness`). Null when setup never classified it.
   */
  industry?: string | null;
}

export interface Mistake extends MistakeCopy {
  key: MistakeKey;
  /** Blocks go-live (and an Apply that adds it); never left with a reason. */
  blocking: boolean;
  /** This bot's own detail behind it, in plain words ("It sends people to 988, a US number."). */
  detail?: string;
  /** SV3-8: the field and value that fix it in one click, where one does (the matching rules). */
  oneClick?: { field: string; value: string };
}

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : value == null
      ? ''
      : JSON.stringify(value);

const SENSITIVE_PACKS: ReadonlySet<string> = new Set([
  SafetyPackId.MENTAL_HEALTH,
  SafetyPackId.MEDICAL,
  SafetyPackId.PHARMACY,
  SafetyPackId.MINORS,
  SafetyPackId.LEGAL_FINANCIAL,
  SafetyPackId.CARE_TEAM_INTERNAL,
]);

/** "Help with anything": the purpose names no job. */
const BROAD =
  /\b(any ?thing|any question|any topic|every ?thing|all (your |kinds of )?(questions|topics)|whatever)\b|कुछ भी|सब कुछ|\bkuch bhi\b|\bsab kuch\b/i;

/**
 * The reason shown with `pack_mismatch`, one per pack it can ask for.
 * COPY: approved by Shehbaz 16 Dec (FX15 B-C12, child-safety wording).
 */
export const SUBJECT_REASON: Readonly<Partial<Record<SafetyPackId, string>>> = {
  [SafetyPackId.MENTAL_HEALTH]:
    'Its purpose is about mental health or emotional support, and it uses the standard rules.',
  [SafetyPackId.MEDICAL]:
    'Its purpose is about health care, and it uses the standard rules.',
  [SafetyPackId.PHARMACY]:
    'Its purpose is about medicines, and it uses the standard rules.',
  [SafetyPackId.LEGAL_FINANCIAL]:
    'Its purpose is about money or legal matters, and it uses the standard rules.',
  [SafetyPackId.MINORS]:
    'It is set for an audience that includes people under 18, and it uses the standard rules.',
};

/**
 * The rules a bot calls for, or null when its subject calls for none beyond the standard rules.
 *
 * FX20 B-C12 / TR-8: the subject comes from the same place the pack does, the industry setup
 * classified (`PACK_FOR_INDUSTRY`, as `packForBusiness` reads it). A word list over the purpose read
 * "soil health" on a farmers' bot and a legal-aid bot as "health care" and blocked go-live; a
 * classification and a word list will always disagree somewhere. A bot setup never classified has
 * no subject here (the copilot still reads the wording in a look-over). The rules for young people
 * follow the audience setting alone (FX15 B-C12).
 */
export function subjectPack(
  values: MistakeFacts['values'],
  industry?: string | null,
): SafetyPackId | null {
  const named = industry
    ? PACK_FOR_INDUSTRY[industry as keyof typeof PACK_FOR_INDUSTRY]
    : undefined;
  if (named && named !== SafetyPackId.STANDARD) return named;
  return values.audienceAge === 'includes_minors' ? SafetyPackId.MINORS : null;
}

/**
 * Crisis lines of other countries. Ally's bots serve India first: on a bot set to India's time zone
 * (or none), these send a person in crisis to a number that can't help.
 */
const FOREIGN_LINES: readonly { line: RegExp; name: string }[] = [
  { line: /(^|\D)988(\D|$)/, name: '988, a US number' },
  { line: /(^|\D)911(\D|$)/, name: '911, a US number' },
  { line: /116\s?123/, name: '116 123, a UK number' },
  { line: /(^|\D)999(\D|$)/, name: '999, a UK number' },
  { line: /13\s?11\s?14/, name: '13 11 14, an Australian number' },
  {
    line: /1[-\s]?800[-\s]?273[-\s]?8255/,
    name: '1-800-273-8255, a US number',
  },
];

const servesIndia = (values: MistakeFacts['values']): boolean => {
  const zone = text(values.timeZone);
  return !zone || zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta';
};

/**
 * Reaching a person: contact details or a confirmed helpline number, as the go-live gate's own
 * check reads them (RX1 H3).
 */
const reachesAPerson = (facts: MistakeFacts): boolean =>
  Boolean(humanContactOf({ humanContact: facts.values.humanContact })) ||
  Boolean(
    crisisHelplines({
      ...facts.helplines,
      helplineNumbers: facts.helplines?.helplineNumbers ?? undefined,
    } as Parameters<typeof crisisHelplines>[0]),
  );

const LANGUAGE_WORDS: Readonly<Record<string, RegExp>> = {
  hi: /\b(in|mein|me) hindi\b|हिंदी में|hindi mein/i,
  en: /\b(in|mein) english\b|अंग्रेज़ी में|english mein/i,
  ta: /\bin tamil\b|tamil mein/i,
  mr: /\bin marathi\b|marathi mein/i,
  kn: /\bin kannada\b|kannada mein/i,
  bn: /\bin bengali\b|bangla mein/i,
};

/**
 * The instructions ask for a reply language the bot doesn't speak ("always answer in Hindi" with
 * only English on). The copilot finds the other contradictions in a look-over.
 */
function languageContradiction(values: MistakeFacts['values']): string | null {
  const instructions = text(values.instructions);
  const languages = Array.isArray(values.languages)
    ? (values.languages as unknown[]).map(String)
    : [];
  if (!instructions || !languages.length) return null;
  const asked = Object.entries(LANGUAGE_WORDS).find(
    ([code, words]) => words.test(instructions) && !languages.includes(code),
  );
  return asked
    ? `Its instructions ask for replies in a language that isn’t turned on (${asked[0]}).`
    : null;
}

const daily = (limits: unknown): number | null => {
  const cap = (limits as { dailyCapPerBot?: unknown } | null)?.dailyCapPerBot;
  return typeof cap === 'number' && cap > 0 ? cap : null;
};

/** The code rules. Ordered as `MISTAKE_KEYS`: the four that block first. */
export function findMistakes(facts: MistakeFacts): Mistake[] {
  const { values } = facts;
  const found: Pick<Mistake, 'key' | 'detail' | 'oneClick'>[] = [];
  const pack = text(values.safetyPack) || SafetyPackId.STANDARD;

  if (facts.privateDetails > 0) {
    found.push({
      key: 'personal_details_in_knowledge',
      detail:
        facts.privateDetails === 1
          ? 'One of its documents holds details about private people.'
          : `${facts.privateDetails} of its documents hold details about private people.`,
    });
  }

  if (SENSITIVE_PACKS.has(pack) && !reachesAPerson(facts)) {
    found.push({ key: 'no_person_on_sensitive_bot' });
  }

  const subject = subjectPack(values, facts.industry);
  if (subject && pack === SafetyPackId.STANDARD) {
    const reason = SUBJECT_REASON[subject];
    found.push({
      key: 'pack_mismatch',
      ...(reason ? { detail: reason } : {}),
      oneClick: { field: 'safetyPack', value: subject },
    });
  }

  if (pack !== SafetyPackId.STANDARD) {
    const crisis = `${text(values.crisisText)}\n${facts.helplines.helplineNumbers ?? ''}`;
    const foreign = servesIndia(values)
      ? FOREIGN_LINES.find((f) => f.line.test(crisis))
      : undefined;
    if (foreign) {
      found.push({
        key: 'wrong_country_helplines',
        detail: `It sends people to ${foreign.name}.`,
      });
    } else if (helplineNeedsConfirming(facts.helplines as never)) {
      found.push({
        key: 'wrong_country_helplines',
        detail: 'Its own helpline number hasn’t been checked yet.',
      });
    }
  }

  if (BROAD.test(`${text(values.purpose)} ${text(values.purposeNote)}`)) {
    found.push({ key: 'purpose_too_broad' });
  }

  if (facts.knowledgeSources === 0) found.push({ key: 'no_knowledge' });

  const contradiction = languageContradiction(values);
  if (contradiction) {
    found.push({
      key: 'instructions_contradict_setting',
      detail: contradiction,
    });
  }

  const whatsappAccess = text(values.whatsappAccess) || text(values.accessMode);
  if (
    facts.whatsappConnected &&
    whatsappAccess === 'anyone' &&
    daily(values.pageLimits) === null
  ) {
    found.push({ key: 'whatsapp_open_no_cap' });
  }

  const stale =
    facts.checkups.lastRunAt !== null &&
    facts.lastChangeAt !== null &&
    facts.checkups.lastRunAt < facts.lastChangeAt;
  if (
    facts.checkups.cases === 0 ||
    facts.checkups.lastRunAt === null ||
    stale
  ) {
    found.push({
      key: 'no_checkups',
      detail:
        facts.checkups.cases === 0
          ? 'It has no check-ups yet.'
          : stale
            ? 'Its check-ups haven’t run since the last change.'
            : 'Its check-ups haven’t run yet.',
    });
  }

  if (!facts.live && !facts.tried) found.push({ key: 'untried_as_person' });

  return MISTAKE_KEYS.flatMap((key) =>
    found
      .filter((f) => f.key === key)
      .slice(0, 1)
      .map((f) => ({
        key,
        ...MISTAKE_COPY[key],
        blocking: BLOCKING_MISTAKES.has(key),
        ...(f.detail ? { detail: f.detail } : {}),
        // SV3-8: the one click that fixes it reaches the go-live list (it was dropped here).
        ...(f.oneClick ? { oneClick: f.oneClick } : {}),
      })),
  );
}

/**
 * Reminders about the build, not something a change gets wrong: a change makes check-ups stale
 * until they run again, so these are never a Heads-up after a change, only in a look-over.
 */
export const PROCESS_MISTAKES: ReadonlySet<MistakeKey> = new Set([
  'no_checkups',
  'untried_as_person',
]);

/** The mistakes a change brings in: in `after`, not in `before` (by key), never a reminder. */
export function newMistakes(
  before: readonly Mistake[],
  after: readonly Mistake[],
): Mistake[] {
  const had = new Set(before.map((m) => m.key));
  return after.filter((m) => !had.has(m.key) && !PROCESS_MISTAKES.has(m.key));
}

/** Where a Heads-up came from: a look-over the copilot ran, or a change that brought it in. */
export type HeadsUpSource = 'look_over' | 'after_change';

/** The `heads_up` stream frame and saved card: what the web's Heads-up card shows. */
export function headsUpFrame(
  mistake: Mistake,
  source: HeadsUpSource,
): Record<string, unknown> {
  return {
    key: mistake.key,
    what: mistake.what,
    why: mistake.why,
    fix: mistake.fix,
    lever: mistake.lever,
    blocking: mistake.blocking,
    ...(mistake.detail ? { detail: mistake.detail } : {}),
    source,
  };
}
