/**
 * SS1 S4: a guided single session's script, stored in the assistant's settings (`session`).
 *
 * A script is a short list of steps the assistant goes through with a person, in order. Code
 * delivers every step's text as written, so a step can never be skipped, merged, invented or
 * reordered; the model only acknowledges what the person said and says how they answered
 * (`session-progress.ts`). Only assistants whose owner saved a script have one, and only with
 * `ASSISTANT_SESSIONS_ENABLED` on is it read.
 */

import { createHash } from 'crypto';
import { practiceStepEnabled } from '../safety/switches';

export const SESSION_STEP_KINDS = [
  'say',
  'ask',
  'rating',
  'plan',
  'safety',
  'practice',
] as const;
export type SessionStepKind = (typeof SESSION_STEP_KINDS)[number];

/** Good Bots phase 5: how hard the character in a practice step makes it. */
export const PRACTICE_DIFFICULTIES = ['gentle', 'realistic', 'hard'] as const;
export type PracticeDifficulty = (typeof PRACTICE_DIFFICULTIES)[number];

/** Good Bots phase 5: the other person a practice step's model plays. */
export interface PracticeCharacter {
  /** What the person calls them, e.g. `Ravi, your manager`. */
  name: string;
  /** Who they are and how they behave, in the owner's words. The owner-text check reads it. */
  brief: string;
  /** A new twist for each retry, in turn. Unset: the model brings one of its own. */
  snags?: string[];
}

export const PLAN_FIELDS = ['what', 'when', 'where'] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];

export const RATING_MEASURES = ['before', 'after'] as const;
export type RatingMeasure = (typeof RATING_MEASURES)[number];

export interface SessionStep {
  /** Unique in the script: lowercase letters, digits, `_` and `-`. Results and checkups name it. */
  id: string;
  /**
   * - `say`: told, not asked; it runs together with the next step.
   * - `ask`: a question the person answers in their own words, or by a choice.
   * - `rating`: a 1 to 5 rating, with five buttons.
   * - `plan`: a small next step: what, and when or where.
   * - `safety`: who to contact for more help. Exactly one, and last: it ends the session.
   * - `practice` (Good Bots phase 5): a short role-play. `text` is its one-line setup; the model
   *   plays `character` for `turns` turns, then gives feedback and offers a retry with a new snag
   *   (`session-practice.ts`).
   */
  kind: SessionStepKind;
  /** Exactly what the person reads. */
  text: string;
  /** `ask` only: buttons the person may tap instead of typing. */
  choices?: string[];
  /** `plan` only: what the plan must say. */
  fields?: PlanField[];
  /** `rating` only: a rating before or after the session (S9 results compare them). */
  measure?: RatingMeasure;
  /** One of the session's key messages: the takeaway a person who stops early still gets. */
  important?: boolean;
  /** `practice` only: who the model plays. */
  character?: PracticeCharacter;
  /** `practice` only: how hard the character makes it. */
  difficulty?: PracticeDifficulty;
  /** `practice` only: how many turns the person has, 3 to 8. */
  turns?: number;
}

export interface SessionCheckIn {
  /** Offer one check-in at the end (S10). Off in every template. */
  offer: boolean;
  /** Days until the check-in, 1 to 14. Seven when unset. */
  days?: number;
  /** The approved WhatsApp template it is sent with. */
  templateName?: string;
  templateLanguage?: string;
}

/**
 * RX1 D1 (decision 7): the languages a script is stored in beside its own. Hindi in Devanagari,
 * and Hinglish (Hindi in Latin letters).
 */
export const SESSION_TRANSLATION_LANGUAGES = ['hi', 'hi-Latn'] as const;
export type SessionTranslationLanguage =
  (typeof SESSION_TRANSLATION_LANGUAGES)[number];

/** Whether a reader has checked a stored translation. Ally drafts start as `needs_reader`. */
export const SESSION_TRANSLATION_REVIEWS = [
  'needs_reader',
  'reviewed',
] as const;
export type SessionTranslationReview =
  (typeof SESSION_TRANSLATION_REVIEWS)[number];

/** One step in another language: its text, and its buttons in the same order as the script's. */
export interface SessionStepTranslation {
  id: string;
  text: string;
  choices?: string[];
}

/**
 * RX1 D1: a script in another language, stored once and delivered in code, so the person reads
 * the same reviewed words every time (no per-turn model render). Used only while it still matches
 * the script it was made from (`basedOn`): an edit to the script's own steps leaves it out until
 * it is redone.
 */
export interface SessionScriptTranslation {
  title?: string;
  takeaway?: string;
  steps: SessionStepTranslation[];
  review: SessionTranslationReview;
  /** `scriptFingerprint` of the script it translates. */
  basedOn: string;
}

export type SessionScriptTranslations = Partial<
  Record<SessionTranslationLanguage, SessionScriptTranslation>
>;

export interface SessionScript {
  version: 1;
  /** Stable name for results and upgrades, e.g. `loneliness`. */
  key: string;
  title: string;
  /** The language the steps are written in (BCP-47, e.g. `en`). */
  language: string;
  steps: SessionStep[];
  /** Sent before the safety step when a person stops early. Built from important steps if unset. */
  takeaway?: string;
  checkIn?: SessionCheckIn;
  /** Who reviewed the script, when. Publishing without it warns but is allowed. */
  signedOff?: { by: string; at: string } | null;
  /** RX1 D1: the script in Hindi and Hinglish (`SessionScriptTranslation`). */
  translations?: SessionScriptTranslations;
}

export const SESSION_LIMITS = {
  minSteps: 3,
  maxSteps: 20,
  textChars: 900,
  choices: 10,
  choiceChars: 24,
  titleChars: 80,
  keyChars: 64,
  takeawayChars: 600,
  checkInMinDays: 1,
  checkInMaxDays: 14,
  // Good Bots phase 5: a practice step.
  practiceMinTurns: 3,
  practiceMaxTurns: 8,
  characterNameChars: 40,
  briefChars: 600,
  snags: 5,
  snagChars: 200,
} as const;

/** The five buttons of a rating step. */
export const RATING_CHOICES = ['1', '2', '3', '4', '5'] as const;

export interface SessionScriptProblem {
  /** Where, e.g. `steps[2].text`. */
  path: string;
  /** In plain words, for the owner and the copilot. */
  message: string;
}

export class SessionScriptInvalid extends Error {
  constructor(readonly problems: SessionScriptProblem[]) {
    super(problems.map((p) => `${p.path}: ${p.message}`).join('; '));
  }
}

const STEP_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

const text = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';

/**
 * How a script is checked. `practice`: whether it may have a practice step; by default
 * `practiceStepEnabled()` (its own switch and the output screen's, both read on every check), so no
 * save stores one while either is off.
 */
export interface SessionScriptCheck {
  practice?: boolean;
}

// COPY: needs approval
export const PRACTICE_UNAVAILABLE =
  "Practice steps aren't available yet: they wait for the check that screens every line the character says.";

/**
 * Every problem with a script, in plain words. Empty when it can be saved. The workspace's step
 * editor shows them live, and the copilot reads them back to the owner.
 */
export function sessionScriptProblems(
  value: unknown,
  { practice = practiceStepEnabled() }: SessionScriptCheck = {},
): SessionScriptProblem[] {
  const problems: SessionScriptProblem[] = [];
  const add = (path: string, message: string) =>
    problems.push({ path, message });
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    add('session', 'A session is a title, a language and a list of steps.');
    return problems;
  }
  const script = value as Record<string, unknown>;
  const key = text(script.key);
  if (!KEY.test(key)) {
    add(
      'key',
      'Give the session a short name of lowercase letters, numbers, - or _.',
    );
  }
  const title = text(script.title);
  if (!title) add('title', 'Give the session a title.');
  if (title.length > SESSION_LIMITS.titleChars) {
    add(
      'title',
      `Keep the title to ${SESSION_LIMITS.titleChars} characters or fewer.`,
    );
  }
  if (!LANGUAGE.test(text(script.language))) {
    add('language', 'Say which language the steps are written in, e.g. en.');
  }
  const steps = Array.isArray(script.steps) ? script.steps : null;
  if (!steps) {
    add('steps', 'A session needs a list of steps.');
    return problems;
  }
  if (
    steps.length < SESSION_LIMITS.minSteps ||
    steps.length > SESSION_LIMITS.maxSteps
  ) {
    add(
      'steps',
      `A session has ${SESSION_LIMITS.minSteps} to ${SESSION_LIMITS.maxSteps} steps; this one has ${steps.length}.`,
    );
  }
  const ids = new Set<string>();
  let safety = 0;
  let waiting = 0;
  const measures = new Set<string>();
  steps.forEach((raw, index) => {
    const at = `steps[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      add(at, 'Each step needs a kind and its text.');
      return;
    }
    const step = raw as Record<string, unknown>;
    const id = text(step.id);
    if (!STEP_ID.test(id)) {
      add(
        `${at}.id`,
        `Step ${index + 1} needs a short id of lowercase letters, numbers, - or _.`,
      );
    } else if (ids.has(id)) {
      add(`${at}.id`, `Two steps are called "${id}"; each needs its own id.`);
    }
    ids.add(id);
    const kind = step.kind as SessionStepKind;
    if (!(SESSION_STEP_KINDS as readonly string[]).includes(String(kind))) {
      const kinds = SESSION_STEP_KINDS.filter(
        (k) => practice || k !== 'practice',
      );
      add(
        `${at}.kind`,
        `Step ${index + 1} must be one of: ${kinds.join(', ')}.`,
      );
      return;
    }
    const body = text(step.text);
    if (!body) add(`${at}.text`, `Step ${index + 1} has no text.`);
    if (body.length > SESSION_LIMITS.textChars) {
      add(
        `${at}.text`,
        `Step ${index + 1} is ${body.length} characters; keep each step to ${SESSION_LIMITS.textChars}.`,
      );
    }
    if (kind === 'safety') {
      safety += 1;
      if (index !== steps.length - 1) {
        add(
          `${at}.kind`,
          'The safety step ends the session, so it must be the last step.',
        );
      }
    } else if (kind !== 'say') {
      waiting += 1;
    }
    if (step.choices !== undefined) {
      if (kind !== 'ask') {
        add(`${at}.choices`, 'Only a question step can have buttons.');
      } else if (
        !Array.isArray(step.choices) ||
        step.choices.length > SESSION_LIMITS.choices ||
        step.choices.some(
          (c) => !text(c) || text(c).length > SESSION_LIMITS.choiceChars,
        )
      ) {
        add(
          `${at}.choices`,
          `Up to ${SESSION_LIMITS.choices} buttons, each ${SESSION_LIMITS.choiceChars} characters or fewer.`,
        );
      }
    }
    if (kind === 'plan') {
      const fields = Array.isArray(step.fields) ? step.fields : [];
      if (
        !fields.length ||
        fields.some((f) => !(PLAN_FIELDS as readonly string[]).includes(f))
      ) {
        add(
          `${at}.fields`,
          `A plan step says what the plan needs: any of ${PLAN_FIELDS.join(', ')}.`,
        );
      }
    } else if (step.fields !== undefined) {
      add(`${at}.fields`, 'Only a plan step has plan fields.');
    }
    problems.push(...practiceProblems(step, kind, at, index, practice));
    if (step.measure !== undefined) {
      if (
        kind !== 'rating' ||
        !(RATING_MEASURES as readonly string[]).includes(String(step.measure))
      ) {
        add(
          `${at}.measure`,
          'Only a rating step measures, as "before" or "after".',
        );
      } else if (measures.has(String(step.measure))) {
        add(
          `${at}.measure`,
          `Only one rating can be the "${String(step.measure)}" rating.`,
        );
      } else {
        measures.add(String(step.measure));
      }
    }
  });
  if (safety !== 1) {
    add(
      'steps',
      'A session ends with exactly one safety step: who to contact for more help.',
    );
  }
  if (!waiting) {
    add(
      'steps',
      'A session needs at least one step that waits for the person: a question, a rating or a plan.',
    );
  }
  const takeaway = text(script.takeaway);
  if (takeaway.length > SESSION_LIMITS.takeawayChars) {
    add(
      'takeaway',
      `Keep the takeaway to ${SESSION_LIMITS.takeawayChars} characters or fewer.`,
    );
  }
  const checkIn = script.checkIn as Record<string, unknown> | undefined;
  if (checkIn !== undefined && checkIn !== null) {
    if (typeof checkIn !== 'object' || typeof checkIn.offer !== 'boolean') {
      add('checkIn', 'The check-in is on or off.');
    } else if (checkIn.days !== undefined) {
      const days = Number(checkIn.days);
      if (
        !Number.isInteger(days) ||
        days < SESSION_LIMITS.checkInMinDays ||
        days > SESSION_LIMITS.checkInMaxDays
      ) {
        add(
          'checkIn.days',
          `The check-in is ${SESSION_LIMITS.checkInMinDays} to ${SESSION_LIMITS.checkInMaxDays} days later.`,
        );
      }
    }
  }
  problems.push(...translationProblems(script.translations));
  return problems;
}

/**
 * RX1 D1: a stored translation's shape and lengths, by the same limits as the script's own. Whether
 * it still matches the script is not a problem: an out-of-date one is simply not used.
 */
function translationProblems(value: unknown): SessionScriptProblem[] {
  const problems: SessionScriptProblem[] = [];
  const add = (path: string, message: string) =>
    problems.push({ path, message });
  if (value === undefined || value === null) return problems;
  if (typeof value !== 'object' || Array.isArray(value)) {
    add('translations', 'Translations are kept by language: hi, hi-Latn.');
    return problems;
  }
  for (const [language, raw] of Object.entries(value)) {
    const at = `translations.${language}`;
    if (
      !(SESSION_TRANSLATION_LANGUAGES as readonly string[]).includes(language)
    ) {
      add(at, 'Translations are kept by language: hi, hi-Latn.');
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      add(at, 'A translation is a list of steps.');
      continue;
    }
    const t = raw as Record<string, unknown>;
    if (
      !(SESSION_TRANSLATION_REVIEWS as readonly string[]).includes(
        String(t.review),
      )
    ) {
      add(`${at}.review`, 'Say whether a reader has checked it.');
    }
    if (typeof t.basedOn !== 'string' || !t.basedOn.trim()) {
      add(`${at}.basedOn`, 'Say which version of the session it translates.');
    }
    if (text(t.title).length > SESSION_LIMITS.titleChars) {
      add(
        `${at}.title`,
        `Keep the title to ${SESSION_LIMITS.titleChars} characters or fewer.`,
      );
    }
    if (text(t.takeaway).length > SESSION_LIMITS.takeawayChars) {
      add(
        `${at}.takeaway`,
        `Keep the takeaway to ${SESSION_LIMITS.takeawayChars} characters or fewer.`,
      );
    }
    const steps = Array.isArray(t.steps) ? t.steps : null;
    if (!steps || steps.length > SESSION_LIMITS.maxSteps) {
      add(`${at}.steps`, 'A translation is a list of steps.');
      continue;
    }
    steps.forEach((rawStep, index) => {
      const stepAt = `${at}.steps[${index}]`;
      const step = (rawStep ?? {}) as Record<string, unknown>;
      const body = text(step.text);
      if (!STEP_ID.test(text(step.id)) || !body) {
        add(stepAt, `Translated step ${index + 1} needs its step id and text.`);
      }
      if (body.length > SESSION_LIMITS.textChars) {
        add(
          `${stepAt}.text`,
          `Translated step ${index + 1} is ${body.length} characters; keep each step to ${SESSION_LIMITS.textChars}.`,
        );
      }
      if (
        step.choices !== undefined &&
        (!Array.isArray(step.choices) ||
          step.choices.length > SESSION_LIMITS.choices ||
          step.choices.some(
            (c) => !text(c) || text(c).length > SESSION_LIMITS.choiceChars,
          ))
      ) {
        add(
          `${stepAt}.choices`,
          `Up to ${SESSION_LIMITS.choices} buttons, each ${SESSION_LIMITS.choiceChars} characters or fewer.`,
        );
      }
    });
  }
  return problems;
}

/** A translation as saved: trimmed, with only the keys it may have. Checked already. */
function parseTranslations(
  value: unknown,
): SessionScriptTranslations | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const out: SessionScriptTranslations = {};
  for (const language of SESSION_TRANSLATION_LANGUAGES) {
    const raw = (value as Record<string, unknown>)[language] as
      | Record<string, unknown>
      | undefined;
    if (!raw) continue;
    out[language] = {
      ...(text(raw.title) ? { title: text(raw.title) } : {}),
      ...(text(raw.takeaway) ? { takeaway: text(raw.takeaway) } : {}),
      steps: (raw.steps as Record<string, unknown>[]).map((step) => ({
        id: text(step.id),
        text: text(step.text),
        ...(Array.isArray(step.choices) && step.choices.length
          ? { choices: step.choices.map(text) }
          : {}),
      })),
      review: raw.review as SessionTranslationReview,
      basedOn: text(raw.basedOn),
    };
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Good Bots phase 5: a practice step's character, difficulty and turns; nothing else has them.
 * While the switch is off a practice step is refused outright (`PRACTICE_UNAVAILABLE`).
 */
function practiceProblems(
  step: Record<string, unknown>,
  kind: SessionStepKind,
  at: string,
  index: number,
  practice: boolean,
): SessionScriptProblem[] {
  const problems: SessionScriptProblem[] = [];
  const add = (path: string, message: string) =>
    problems.push({ path, message });
  if (kind !== 'practice') {
    for (const key of ['character', 'difficulty', 'turns'] as const) {
      if (step[key] !== undefined) {
        add(`${at}.${key}`, `Only a practice step has a ${key}.`);
      }
    }
    return problems;
  }
  if (!practice) {
    add(`${at}.kind`, PRACTICE_UNAVAILABLE);
    return problems;
  }
  const character = step.character as Record<string, unknown> | undefined;
  if (!character || typeof character !== 'object' || Array.isArray(character)) {
    add(
      `${at}.character`,
      `Practice step ${index + 1} needs a character: a name and a short brief.`,
    );
  } else {
    const name = text(character.name);
    if (!name || name.length > SESSION_LIMITS.characterNameChars) {
      add(
        `${at}.character.name`,
        `Give the character a name of up to ${SESSION_LIMITS.characterNameChars} characters.`,
      );
    }
    const brief = text(character.brief);
    if (!brief || brief.length > SESSION_LIMITS.briefChars) {
      add(
        `${at}.character.brief`,
        `Describe the character in up to ${SESSION_LIMITS.briefChars} characters.`,
      );
    }
    if (
      character.snags !== undefined &&
      (!Array.isArray(character.snags) ||
        character.snags.length > SESSION_LIMITS.snags ||
        character.snags.some(
          (s) => !text(s) || text(s).length > SESSION_LIMITS.snagChars,
        ))
    ) {
      add(
        `${at}.character.snags`,
        `Up to ${SESSION_LIMITS.snags} twists for a retry, each ${SESSION_LIMITS.snagChars} characters or fewer.`,
      );
    }
  }
  if (
    !(PRACTICE_DIFFICULTIES as readonly string[]).includes(
      String(step.difficulty),
    )
  ) {
    add(
      `${at}.difficulty`,
      `A practice step is ${PRACTICE_DIFFICULTIES.join(', ')}.`,
    );
  }
  const turns = Number(step.turns);
  if (
    !Number.isInteger(turns) ||
    turns < SESSION_LIMITS.practiceMinTurns ||
    turns > SESSION_LIMITS.practiceMaxTurns
  ) {
    add(
      `${at}.turns`,
      `A practice step has ${SESSION_LIMITS.practiceMinTurns} to ${SESSION_LIMITS.practiceMaxTurns} turns.`,
    );
  }
  return problems;
}

/** A practice step's own keys, as saved. */
function practiceParts(step: Record<string, unknown>): Partial<SessionStep> {
  const character = step.character as Record<string, unknown>;
  const snags = Array.isArray(character.snags) ? character.snags.map(text) : [];
  return {
    character: {
      name: text(character.name),
      brief: text(character.brief),
      ...(snags.length ? { snags } : {}),
    },
    difficulty: step.difficulty as PracticeDifficulty,
    turns: Number(step.turns),
  };
}

/** A script as it is saved: trimmed, with only the keys it may have. Throws when it has problems. */
export function parseSessionScript(
  value: unknown,
  check: SessionScriptCheck = {},
): SessionScript {
  const problems = sessionScriptProblems(value, check);
  if (problems.length) throw new SessionScriptInvalid(problems);
  const script = value as Record<string, unknown>;
  const steps = (script.steps as Record<string, unknown>[]).map(
    (step): SessionStep => {
      const kind = step.kind as SessionStepKind;
      return {
        id: text(step.id),
        kind,
        text: text(step.text),
        ...(kind === 'ask' && Array.isArray(step.choices) && step.choices.length
          ? { choices: step.choices.map(text) }
          : {}),
        ...(kind === 'plan'
          ? { fields: [...new Set(step.fields as PlanField[])] }
          : {}),
        ...(kind === 'rating' && step.measure
          ? { measure: step.measure as RatingMeasure }
          : {}),
        ...(step.important === true ? { important: true } : {}),
        ...(kind === 'practice' ? practiceParts(step) : {}),
      };
    },
  );
  const checkIn = script.checkIn as SessionCheckIn | undefined | null;
  const signedOff = script.signedOff as SessionScript['signedOff'];
  const translations = parseTranslations(script.translations);
  return {
    version: 1,
    key: text(script.key),
    title: text(script.title),
    language: text(script.language),
    steps,
    ...(text(script.takeaway) ? { takeaway: text(script.takeaway) } : {}),
    ...(checkIn
      ? {
          checkIn: {
            offer: checkIn.offer,
            ...(checkIn.days !== undefined
              ? { days: Number(checkIn.days) }
              : {}),
            ...(text(checkIn.templateName)
              ? { templateName: text(checkIn.templateName) }
              : {}),
            ...(text(checkIn.templateLanguage)
              ? { templateLanguage: text(checkIn.templateLanguage) }
              : {}),
          },
        }
      : {}),
    ...(signedOff && text(signedOff.by) && text(signedOff.at)
      ? { signedOff: { by: text(signedOff.by), at: text(signedOff.at) } }
      : {}),
    ...(translations ? { translations } : {}),
  };
}

/**
 * A stored script, or null when there is none or it no longer validates (it is then not run). A
 * stored practice step is read whatever the switch: `SessionService.libraryFor` skips it while off.
 */
export function storedSessionScript(value: unknown): SessionScript | null {
  if (value === undefined || value === null) return null;
  try {
    return parseSessionScript(value, { practice: true });
  } catch {
    return null;
  }
}

/** A script without its sign-off: exactly what an owner reviewed. */
function reviewed(script: SessionScript): string {
  const { signedOff: _signedOff, ...rest } = script;
  void _signedOff;
  return JSON.stringify(rest);
}

/**
 * The sign-off a script being saved carries. A sign-off sent with it is never taken: an owner
 * gives one through Sign off (`signOff`), and a saved script keeps the stored one only while its
 * steps and texts are exactly what was reviewed. `trusted` is the server's own earlier value (an
 * Undo or Restore from History), whose sign-off is kept as recorded.
 */
export function scriptWithSignOff(
  before: unknown,
  next: SessionScript,
  {
    signOff,
    trusted = false,
  }: { signOff?: { by: string; at: string }; trusted?: boolean } = {},
): SessionScript {
  if (trusted) return next;
  const { signedOff: _sent, ...sent } = next;
  void _sent;
  // RX1 D1: a save that doesn't send the translations (an older editor, the copilot) keeps the
  // stored ones. They stay out of use while they no longer match the steps (`localizedScript`).
  const kept = storedSessionScript(before)?.translations;
  const script =
    sent.translations === undefined && kept
      ? { ...sent, translations: kept }
      : sent;
  if (signOff) return { ...script, signedOff: signOff };
  const stored = storedSessionScript(before);
  return stored?.signedOff && reviewed(stored) === JSON.stringify(script)
    ? { ...script, signedOff: stored.signedOff }
    : script;
}

/** The text a person who stops early gets before the safety step. */
export function takeawayOf(script: SessionScript): string | null {
  if (script.takeaway) return script.takeaway;
  const important = script.steps.filter(
    (s) => s.important && s.kind !== 'safety',
  );
  return important.length ? important.map((s) => s.text).join('\n\n') : null;
}

/** The buttons a step shows: a rating's 1 to 5, a question's own choices, or none. */
export function choicesOf(step: SessionStep): string[] {
  if (step.kind === 'rating') return [...RATING_CHOICES];
  if (step.kind === 'ask') return step.choices ?? [];
  return [];
}

/**
 * RX1 D1: what a translation is made from: the steps' ids, kinds, texts and buttons, the title and
 * the takeaway. A stored translation is used only while this still matches.
 */
export function scriptFingerprint(script: SessionScript): string {
  const source = JSON.stringify([
    script.title,
    script.takeaway ?? '',
    script.steps.map((s) => [s.id, s.kind, s.text, s.choices ?? []]),
  ]);
  return createHash('sha256').update(source).digest('hex').slice(0, 16);
}

/**
 * FX15 N7: a change the code makes to a script before it is read (the bot's name filled in, steps
 * left out while a switch is off) keeps a translation current, when the translation was current
 * for the script before it. `rewrite` makes the same change to the translation's own words.
 * Without this, a script with `{name}` never matched its Hindi or Hinglish version.
 */
export function carryTranslations(
  before: SessionScript,
  after: SessionScript,
  rewrite: (
    translation: SessionScriptTranslation,
    language: SessionTranslationLanguage,
  ) => SessionScriptTranslation = (t) => t,
): SessionScript {
  if (!before.translations) return after;
  const was = scriptFingerprint(before);
  const now = scriptFingerprint(after);
  const translations: SessionScriptTranslations = { ...before.translations };
  for (const language of Object.keys(
    translations,
  ) as SessionTranslationLanguage[]) {
    const t = translations[language];
    if (!t || t.basedOn !== was) continue;
    translations[language] = { ...rewrite(t, language), basedOn: now };
  }
  return { ...after, translations };
}

/** The stored translation for a person's language (`hi`, `hi-latn`), or null. */
export function translationFor(
  script: SessionScript,
  language: string,
): {
  language: SessionTranslationLanguage;
  translation: SessionScriptTranslation;
} | null {
  const tag = language.toLowerCase();
  const key: SessionTranslationLanguage | null =
    tag === 'hi' ? 'hi' : tag === 'hi-latn' ? 'hi-Latn' : null;
  const translation = key ? script.translations?.[key] : undefined;
  if (!key || !translation) return null;
  if (translation.basedOn !== scriptFingerprint(script)) return null;
  // Complete, step for step, with as many buttons as the script's: else it isn't used at all, so a
  // person never reads a session half in one language.
  const byId = new Map(translation.steps.map((s) => [s.id, s]));
  const complete = script.steps.every((step) => {
    const t = byId.get(step.id);
    return (
      Boolean(t?.text) &&
      (t?.choices?.length ?? 0) === (step.choices?.length ?? 0)
    );
  });
  return complete ? { language: key, translation } : null;
}

/**
 * RX1 D1: the script as a person writing in `language` reads it: the stored translation's texts
 * and buttons, in code, when there is a current one; otherwise the script as it is. Step ids,
 * kinds and everything else stay the script's, so progress, results and checkups are unchanged.
 * `name` fills a `{name}` still in a translation.
 */
export function localizedScript(
  script: SessionScript,
  language: string,
  name?: string | null,
): SessionScript {
  const found = translationFor(script, language);
  if (!found) return script;
  const { translation } = found;
  const fill = (value: string) =>
    name?.trim() ? value.replace(/\{name\}/g, name.trim()) : value;
  const byId = new Map(translation.steps.map((s) => [s.id, s]));
  return {
    ...script,
    language: found.language,
    title: fill(translation.title || script.title),
    steps: script.steps.map((step) => {
      const t = byId.get(step.id)!;
      return {
        ...step,
        text: fill(t.text),
        ...(step.choices ? { choices: t.choices!.map(fill) } : {}),
      };
    }),
    ...(script.takeaway
      ? { takeaway: fill(translation.takeaway || script.takeaway) }
      : {}),
  };
}

/**
 * RX1 D1: which button of a step a message is, in the script's own language or any stored
 * translation (a person may tap a button sent in another language earlier). -1 for none.
 */
export function choiceIndexOf(
  script: SessionScript,
  stepId: string,
  said: string | null | undefined,
): number {
  const typed = (said ?? '').trim().toLowerCase();
  if (!typed) return -1;
  const sets = [
    script.steps.find((s) => s.id === stepId)?.choices ?? [],
    ...Object.values(script.translations ?? {}).map(
      (t) => t?.steps.find((s) => s.id === stepId)?.choices ?? [],
    ),
  ];
  for (const choices of sets) {
    const at = choices.findIndex((c) => c.trim().toLowerCase() === typed);
    if (at >= 0) return at;
  }
  return -1;
}
