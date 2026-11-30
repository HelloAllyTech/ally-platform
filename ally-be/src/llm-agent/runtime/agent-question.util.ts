import { v4 as uuidv4 } from 'uuid';
import { AgentToolDefinition } from '../type/agent-llm.type';

/**
 * Option cards: the question an agent asks a person, normalised the same way
 * for every agent that asks one. Extracted from Course Copilot (its
 * `ask_trainer` normalisation) so the character interview and the assistant
 * copilot stop carrying their own copies of it.
 *
 * The rules: ids are minted here, never trusted from the model; a "select"
 * with no usable options becomes a free-text question; at most one option is
 * recommended unless the caller says otherwise; a recommendation written into
 * a label ("Warm (recommended)") comes off the label and becomes the flag, so
 * the card never shows it twice.
 */

export const AGENT_SELECT_KINDS = [
  'singleSelect',
  'multiSelect',
  'dropdown',
] as const;
export const AGENT_QUESTION_KINDS = [
  ...AGENT_SELECT_KINDS,
  'freeText',
] as const;
export type AgentQuestionKind = (typeof AGENT_QUESTION_KINDS)[number];

export interface AgentQuestionOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
  /** A machine value behind the label (a language id), when the agent supplies one. */
  value?: string;
}

export interface AgentQuestion {
  id: string;
  prompt: string;
  kind: AgentQuestionKind;
  rationale?: string;
  options?: AgentQuestionOption[];
  allowCustom: boolean;
  allowNone?: boolean;
  minSelections?: number;
  maxSelections?: number;
}

const MARK =
  /\s*(?:[([]\s*recommended\s*[)\]]|[-–—:]\s*recommended)\s*[.!]?\s*$/i;
const LEADING = /^\s*(?:[([]\s*recommended\s*[)\]]|recommended\s*[:–—-])\s*/i;

/**
 * The model sometimes writes the recommendation into an option's label ("Peer supporters
 * (recommended)") as well as setting recommended:true, and the admin UI adds its own
 * "Recommended" badge, so the person saw it twice. The mark comes off the label and becomes the
 * flag; the one-recommended rule then applies.
 */
export function stripRecommendedMark(label: string): {
  label: string;
  marked: boolean;
} {
  const stripped = label.replace(MARK, '').replace(LEADING, '').trim();
  return stripped && stripped !== label.trim()
    ? { label: stripped, marked: true }
    : { label: label.trim(), marked: false };
}

export interface NormaliseOptionsSettings {
  /** Keep every recommendation (a question that may recommend several answers). */
  manyRecommended?: boolean;
}

/** Options as the model sent them (strings or objects), cleaned, deduplicated and marked. */
export function normaliseAgentOptions(
  raw: unknown,
  settings: NormaliseOptionsSettings = {},
): AgentQuestionOption[] {
  if (!Array.isArray(raw)) return [];
  const options = raw
    .map((option): AgentQuestionOption | null => {
      if (typeof option === 'string') {
        const mark = stripRecommendedMark(option);
        const value = mark.label;
        return value
          ? {
              id: value,
              label: value,
              ...(mark.marked ? { recommended: true } : {}),
            }
          : null;
      }
      if (option && typeof option === 'object') {
        const source = option as Record<string, any>;
        const rawLabel = String(source.label ?? source.id ?? '').trim();
        const mark = stripRecommendedMark(rawLabel);
        const label = mark.label;
        const rawId = String(source.id ?? source.label ?? '').trim();
        // An id copied from the marked label loses the mark too.
        const id = rawId === rawLabel ? label : rawId;
        if (!id || !label) return null;
        return {
          id,
          label,
          ...(source.description
            ? { description: String(source.description) }
            : {}),
          ...(source.recommended || mark.marked ? { recommended: true } : {}),
          ...(source.value !== undefined &&
          source.value !== null &&
          String(source.value).trim()
            ? { value: String(source.value).trim() }
            : {}),
        };
      }
      return null;
    })
    .filter((option): option is AgentQuestionOption => Boolean(option));
  // Two options with one id make an answer ambiguous: the first wins.
  const seenIds = new Set<string>();
  const unique = options.filter((option) =>
    seenIds.has(option.id) ? false : (seenIds.add(option.id), true),
  );
  if (settings.manyRecommended) return unique;
  let seen = false;
  for (const option of unique) {
    if (!option.recommended) continue;
    if (seen) delete option.recommended;
    else seen = true;
  }
  return unique;
}

export interface BuildQuestionSettings extends NormaliseOptionsSettings {
  /** The kind used when the model names none or an unknown one. Default free text. */
  defaultKind?: AgentQuestionKind;
  /** Every card takes a typed answer, whatever the model asked for. */
  alwaysAllowCustom?: boolean;
  /** For tests: the id to mint. */
  id?: string;
}

/** An ask tool's input, as the card the person sees. */
export function buildAgentQuestion(
  input: Record<string, any>,
  settings: BuildQuestionSettings = {},
): AgentQuestion {
  const fallback = settings.defaultKind ?? 'freeText';
  let kind = String(input?.kind ?? fallback) as AgentQuestionKind;
  if (!(AGENT_QUESTION_KINDS as readonly string[]).includes(kind)) {
    kind = fallback;
  }
  const isSelect = (AGENT_SELECT_KINDS as readonly string[]).includes(kind);
  const options = isSelect
    ? normaliseAgentOptions(input?.options, settings)
    : [];
  return {
    id: settings.id ?? uuidv4(),
    prompt: String(input?.prompt ?? '').trim(),
    kind: isSelect && !options.length ? 'freeText' : kind,
    ...(input?.rationale ? { rationale: String(input.rationale) } : {}),
    ...(options.length ? { options } : {}),
    // A select with no escape hatch forces a wrong answer: on by default.
    allowCustom: settings.alwaysAllowCustom
      ? true
      : isSelect
        ? input?.allowCustom !== false
        : Boolean(input?.allowCustom),
    ...(input?.allowNone ? { allowNone: true } : {}),
    ...(typeof input?.minSelections === 'number'
      ? { minSelections: input.minSelections }
      : {}),
    ...(typeof input?.maxSelections === 'number'
      ? { maxSelections: input.maxSelections }
      : {}),
  };
}

/** A structured answer to a card, as the stream route receives it. */
export interface AgentQuestionAnswer {
  selectedOptionIds?: string[];
  customValues?: string[];
  none?: boolean;
}

/**
 * The person's message plus a deterministic rendering of a structured
 * answer, as the transcript stores it and the model reads it:
 * `[answers question <id>] text [selected ids: a | custom: "b"]`.
 */
export function renderAgentAnswer(input: {
  message?: string | null;
  questionId?: string | null;
  answer?: AgentQuestionAnswer | null;
}): string {
  const prefix = input.questionId
    ? `[answers question ${input.questionId}] `
    : '';
  const base = (input.message ?? '').trim();
  const answer = input.answer;
  if (!answer) return `${prefix}${base}`.trim();
  const parts: string[] = [];
  if (answer.none) parts.push('none of these');
  if (answer.selectedOptionIds?.length) {
    parts.push(`selected ids: ${answer.selectedOptionIds.join(', ')}`);
  }
  if (answer.customValues?.length) {
    parts.push(
      `custom: ${answer.customValues.map((value) => `"${value}"`).join(', ')}`,
    );
  }
  return `${prefix}${base}${parts.length ? ` [${parts.join(' | ')}]` : ''}`.trim();
}

/** The input schema every ask tool shares; agents add their own description and fields. */
export function askToolDefinition(
  name: string,
  description: string,
  extraProperties: Record<string, any> = {},
): AgentToolDefinition {
  return {
    name,
    description,
    input_schema: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
        kind: { type: 'string', enum: [...AGENT_QUESTION_KINDS] },
        rationale: { type: 'string' },
        options: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              description: { type: 'string' },
              recommended: { type: 'boolean' },
            },
            required: ['id', 'label'],
          },
        },
        allowCustom: { type: 'boolean' },
        allowNone: { type: 'boolean' },
        minSelections: { type: 'number' },
        maxSelections: { type: 'number' },
        ...extraProperties,
      },
      required: ['prompt', 'kind'],
    },
  };
}
