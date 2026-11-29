import { packFor } from 'src/bot-draft/safety-pack/safety-packs';

/**
 * Decision notes for an existing assistant (plan P7, stories X1 and C8): its current
 * configuration and any saved setup answers, written as notes the Authors can edit or delete.
 * Pure and deterministic: no model call, so no cost and no AI task registry row.
 */

/** The parts of an assistant the notes are made from. */
export interface SeedSource {
  name?: string | null;
  purpose?: string | null;
  purposeNote?: string | null;
  answerMode?: string | null;
  accessMode?: string | null;
  safetyPack?: string | null;
  persona?: {
    displayName?: string;
    tone?: string;
    defaultLanguage?: string;
  } | null;
  rules?: { never?: string[]; avoid?: string[] } | null;
  audienceAge?: string | null;
  /** `bot_drafts.answers.values` of its working copy: the builder's saved answers. */
  draftAnswers?: Record<string, unknown> | null;
  /** `chatbot_template_installs.setup_answers`: a template's setup questions. */
  templateAnswers?: Record<string, unknown> | null;
}

export interface SeedNote {
  text: string;
  reason: string;
}

const FROM_SETTINGS = 'From its settings when the copilot arrived';
const FROM_ANSWERS = 'From the answers saved when it was set up';
/** Notes are short; a long instruction is summarised by its first words. */
const MAX = 240;
/** At most this many rules and saved answers each, so the list stays readable. */
const MAX_ITEMS = 5;

const clip = (text: string) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > MAX ? `${t.slice(0, MAX - 1).trimEnd()}…` : t;
};

const ANSWER_MODE: Record<string, string> = {
  documents_only:
    'Answers only from its own documents and declines anything else',
  documents_and_general:
    'Answers from its documents first, and from general knowledge when they do not cover it',
};

/** `chatbots.purpose` is a code (PurposeId); the note says what it means. */
const PURPOSE: Record<string, string> = {
  answer: 'answering questions from its own material',
  enquiries: 'taking enquiries and bookings',
  training: 'training and practice',
  guide: 'guiding people step by step',
};

const AUDIENCE_AGE: Record<string, string> = {
  adults: 'Its audience is adults',
  includes_minors: 'Its audience includes people under 18',
};

const ACCESS_MODE: Record<string, string> = {
  anyone: 'Anyone who messages it can use it',
  recognised: 'Only people Ally recognises can use it',
  listed: 'Only the people and organisations on its list can use it',
};

/** Saved answers that say nothing: skipped questions and empty values. */
const EMPTY_ANSWER = /^(skipped|skip|n\/a|none|-)?$/i;

function answerText(value: unknown): string | null {
  if (typeof value === 'string') {
    return EMPTY_ANSWER.test(value.trim()) ? null : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    const parts = value.map(answerText).filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }
  return null;
}

/** "volunteer_hours" → "Volunteer hours". */
const label = (key: string) => {
  const t = key.replace(/[_-]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function seedDecisionNotes(source: SeedSource): SeedNote[] {
  const notes: SeedNote[] = [];
  const add = (text: string | null | undefined, reason = FROM_SETTINGS) => {
    if (text && text.trim()) notes.push({ text: clip(text), reason });
  };

  const purpose =
    source.purposeNote?.trim() || PURPOSE[source.purpose?.trim() ?? ''];
  if (purpose) add(`What it is for: ${purpose}`);
  const name = source.persona?.displayName?.trim();
  if (name && name !== source.name?.trim()) add(`It answers as “${name}”`);
  if (source.persona?.tone?.trim()) add(`Tone: ${source.persona.tone.trim()}`);
  if (source.persona?.defaultLanguage?.trim()) {
    add(`Default language: ${source.persona.defaultLanguage.trim()}`);
  }
  if (source.answerMode) add(ANSWER_MODE[source.answerMode]);
  if (source.accessMode) add(ACCESS_MODE[source.accessMode]);
  if (source.audienceAge) add(AUDIENCE_AGE[source.audienceAge]);
  const pack = packFor(source.safetyPack);
  if (pack) add(`Safety setting: ${pack.name}`);
  for (const rule of (source.rules?.never ?? []).slice(0, MAX_ITEMS)) {
    add(`Never: ${rule}`);
  }
  for (const rule of (source.rules?.avoid ?? []).slice(0, MAX_ITEMS)) {
    add(`Avoid: ${rule}`);
  }

  const answers = [
    ...Object.entries(source.templateAnswers ?? {}),
    ...Object.entries(source.draftAnswers ?? {}),
  ];
  const seen = new Set<string>();
  let kept = 0;
  for (const [key, value] of answers) {
    const text = answerText(value);
    // The name is the assistant's own: not a decision to note.
    if (key === 'name' && text?.trim() === source.name?.trim()) continue;
    if (!text || seen.has(key) || kept >= MAX_ITEMS) continue;
    seen.add(key);
    kept += 1;
    add(`${label(key)}: ${text}`, FROM_ANSWERS);
  }
  return notes;
}
