import { AgentBuilderField } from '../enum/agent-builder-field.enum';
import { ROLE_INSTRUCTION_MAX_CHARS } from './approved-plan.util';

/**
 * Roleplay Pilot phase 1: what a complete generated field looks like, checked in code after
 * every Agent Builder field call (the wizard's and Course Copilot's alike). A field that fails
 * gets one repair call told what was wrong; what is still wrong comes back to the caller as
 * named problems instead of a silently empty or cut-off field.
 */

/** The form's limits (CreateScenarioDto / agentBuilderApply.ts MAX_LENGTHS). */
export const AGENT_BUILDER_FIELD_LIMITS: Partial<
  Record<AgentBuilderField, number>
> = {
  [AgentBuilderField.TITLE]: 100,
  [AgentBuilderField.CHALLENGE_DESCRIPTION]: 1000,
  [AgentBuilderField.ROLE_INSTRUCTION]: ROLE_INSTRUCTION_MAX_CHARS,
  [AgentBuilderField.BACKSTORY]: 2500,
};

/** How a condense call names the field it is shortening. */
export const AGENT_BUILDER_FIELD_NAMES: Partial<
  Record<AgentBuilderField, string>
> = {
  [AgentBuilderField.TITLE]: 'the roleplay title',
  [AgentBuilderField.CHALLENGE_DESCRIPTION]:
    'the challenge description the learner reads before starting (HTML)',
  [AgentBuilderField.ROLE_INSTRUCTION]:
    'the role instruction the AI client plays from (who it is, how it talks and behaves)',
  [AgentBuilderField.BACKSTORY]: "the character's backstory",
};

/** The shortest text that still does the field's job. */
const MIN_CHARS: Partial<Record<AgentBuilderField, number>> = {
  [AgentBuilderField.CHALLENGE_DESCRIPTION]: 60,
  [AgentBuilderField.ROLE_INSTRUCTION]: 300,
  [AgentBuilderField.BACKSTORY]: 300,
};

/** Fields whose text must end on a finished sentence (a cut-off answer does not). */
const ENDS_ON_SENTENCE = new Set<AgentBuilderField>([
  AgentBuilderField.CHALLENGE_DESCRIPTION,
  AgentBuilderField.ROLE_INSTRUCTION,
  AgentBuilderField.BACKSTORY,
]);

export const MIN_OPENING_STATEMENTS = 3;
export const MIN_STYLE_SAMPLES = 3;
export const MIN_FILLER_WORDS = 3;
export const MIN_STATES = 3;
export const MIN_REMINDERS = 1;

export interface AgentBuilderFieldCheckContext {
  /** The length the field must fit in, when it differs from the form's limit. */
  maxChars?: number;
  /** How many knowledge sources were asked for. */
  numKnowledgeSources?: number;
}

export interface AgentBuilderFieldCheck {
  complete: boolean;
  problems: string[];
  /** A repair call was made because the first answer failed. */
  repaired: boolean;
}

const plain = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Ends like a finished sentence: . ! ? or a closing quote or bracket after one. */
export const endsOnSentence = (text: string): boolean =>
  /[.!?…]["'”’)\]]*$/.test(text.trim());

const isFilled = (v: unknown): boolean =>
  v !== undefined && v !== null && String(v).trim() !== '';

/** The limit a field is held to: the caller's (a smaller role-instruction budget) or the form's. */
export function agentBuilderFieldLimit(
  field: AgentBuilderField,
  ctx: AgentBuilderFieldCheckContext = {},
): number | undefined {
  return ctx.maxChars ?? AGENT_BUILDER_FIELD_LIMITS[field];
}

/**
 * The problems with one generated field value, in words a trainer can read; empty when the
 * field is complete. Fields with no rule here (languages, voices) pass.
 */
export function checkAgentBuilderField(
  field: AgentBuilderField,
  value: unknown,
  ctx: AgentBuilderFieldCheckContext = {},
): string[] {
  const problems: string[] = [];
  const limit = agentBuilderFieldLimit(field, ctx);
  switch (field) {
    case AgentBuilderField.TITLE:
    case AgentBuilderField.CHALLENGE_DESCRIPTION:
    case AgentBuilderField.ROLE_INSTRUCTION:
    case AgentBuilderField.BACKSTORY: {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return ['empty'];
      const text =
        field === AgentBuilderField.CHALLENGE_DESCRIPTION ? plain(raw) : raw;
      if (limit !== undefined && raw.length > limit) {
        problems.push(
          `${raw.length} characters, over the ${limit}-character limit`,
        );
      }
      const min = MIN_CHARS[field];
      if (min !== undefined && text.length < min) {
        problems.push(`only ${text.length} characters, too short to be useful`);
      }
      if (ENDS_ON_SENTENCE.has(field) && !endsOnSentence(text)) {
        problems.push('ends mid-sentence');
      }
      return problems;
    }
    case AgentBuilderField.PERSONA: {
      const p = (value && typeof value === 'object' ? value : {}) as Record<
        string,
        unknown
      >;
      const missing = ['name', 'age', 'gender', 'profession'].filter(
        (key) => !isFilled(p[key]),
      );
      if (missing.length) problems.push(`missing ${missing.join(', ')}`);
      const age = Number(p.age);
      if (isFilled(p.age) && !(Number.isInteger(age) && age > 0 && age < 120)) {
        problems.push(`age "${String(p.age)}" is not a number of years`);
      }
      return problems;
    }
    case AgentBuilderField.KNOWLEDGE_SOURCES: {
      const items = Array.isArray(value) ? value : [];
      const usable = items.filter(
        (s) => isFilled(s?.title) && isFilled(s?.content),
      );
      const wanted = ctx.numKnowledgeSources ?? 1;
      if (usable.length < wanted) {
        problems.push(`${usable.length} of ${wanted} knowledge sources`);
      }
      return problems;
    }
    case AgentBuilderField.STATES: {
      const items = Array.isArray(value) ? value : [];
      const usable = items.filter(
        (s) => isFilled(s?.name) && isFilled(s?.guidelines),
      );
      if (usable.length < MIN_STATES) {
        problems.push(`${usable.length} usable states, needs ${MIN_STATES}`);
      }
      return problems;
    }
    case AgentBuilderField.OPENING_STATEMENTS:
    case AgentBuilderField.REMINDERS: {
      const count = typeof value === 'string' ? lines(value).length : 0;
      const min =
        field === AgentBuilderField.REMINDERS
          ? MIN_REMINDERS
          : MIN_OPENING_STATEMENTS;
      if (count < min) problems.push(`${count} of at least ${min} lines`);
      return problems;
    }
    case AgentBuilderField.LINGUISTIC_STYLE_SAMPLES:
    case AgentBuilderField.ALLOWED_FILLER_WORDS: {
      const items = Array.isArray(value)
        ? value.filter((item) => isFilled(item))
        : [];
      const min =
        field === AgentBuilderField.LINGUISTIC_STYLE_SAMPLES
          ? MIN_STYLE_SAMPLES
          : MIN_FILLER_WORDS;
      if (items.length < min) {
        problems.push(`${items.length} of at least ${min}`);
      }
      return problems;
    }
    default:
      return problems;
  }
}

/**
 * The note added to the writer's brief: its limit, up front, so it writes to fit rather than
 * being cut. Only for the fields with a length limit. The field's prompt may name a longer
 * length (the role instruction's says 1400, before the plan's moments are added), so the note
 * says it wins.
 */
export function agentBuilderLimitNote(
  field: AgentBuilderField,
  ctx: AgentBuilderFieldCheckContext = {},
): string {
  const limit = agentBuilderFieldLimit(field, ctx);
  if (limit === undefined || field === AgentBuilderField.TITLE) return '';
  return (
    `Length: at most ${limit} characters in all (about ${Math.floor(limit / 6)} words). ` +
    'This limit replaces any other length in your instructions. ' +
    'Plan the text to fit and finish on a complete sentence; anything over the limit is rejected.' +
    (field === AgentBuilderField.CHALLENGE_DESCRIPTION
      ? ' HTML tags count toward the limit, so keep the visible text to about ' +
        `${Math.round(limit * 0.8)} characters.`
      : '')
  );
}

/**
 * The note for the one repair call: what the first answer got wrong and, when it was too long,
 * by how much, so the writer cuts rather than trims.
 */
export function agentBuilderRepairNote(
  field: AgentBuilderField,
  problems: string[],
  ctx: AgentBuilderFieldCheckContext = {},
  previous?: unknown,
): string {
  const limit = agentBuilderFieldLimit(field, ctx);
  const length = typeof previous === 'string' ? previous.trim().length : 0;
  const overBy =
    limit !== undefined && length > limit
      ? ` It was ${length} characters, ${length - limit} too many: write about ` +
        `${Math.floor((limit / length) * 100)}% of that length, keeping what matters most.`
      : '';
  return (
    `Your previous answer for this field was rejected: ${problems.join('; ')}.` +
    overBy +
    ' Write the whole field again, complete' +
    (limit !== undefined ? `, within ${limit} characters` : '') +
    '. Do not leave anything out and do not stop mid-sentence.'
  );
}

/** A problem that only says the text is too long. */
export const isOverLimitProblem = (problem: string): boolean =>
  /over the \d+-character limit/.test(problem);

/**
 * What a condense call asks for, in words rather than characters (the writer cannot count
 * characters): aim at 85% of the limit, because it overshoots a length it is given.
 */
export function condenseRequest(
  text: string,
  limit: number,
): { words: number; targetWords: number; cutPercent: number } {
  const length = Math.max(1, text.length);
  const share = Math.min(1, (limit * 0.85) / length);
  const words = text.split(/\s+/).filter(Boolean).length;
  return {
    words,
    targetWords: Math.max(1, Math.floor(words * share)),
    cutPercent: Math.max(10, Math.round((1 - share) * 100)),
  };
}

/** A condensed answer as plain text: without markdown fences or wrapping quotes. */
export function cleanCondensedText(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/^```(?:html|text)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
}

/** Of two answers, the one with fewer problems (the first on a tie). */
export function betterAgentBuilderAnswer<T>(
  first: { value: T; problems: string[] },
  second: { value: T; problems: string[] } | undefined,
): { value: T; problems: string[] } {
  if (!second) return first;
  return second.problems.length < first.problems.length ? second : first;
}
