/**
 * SS1 S4: a guided single session's script, stored in the assistant's settings (`session`).
 *
 * A script is a short list of steps the assistant goes through with a person, in order. Code
 * delivers every step's text as written, so a step can never be skipped, merged, invented or
 * reordered; the model only acknowledges what the person said and says how they answered
 * (`session-progress.ts`). Only assistants whose owner saved a script have one, and only with
 * `ASSISTANT_SESSIONS_ENABLED` on is it read.
 */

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
  return problems;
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
  const { signedOff: _sent, ...script } = next;
  void _sent;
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
