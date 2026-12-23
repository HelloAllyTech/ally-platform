import { versionOf } from 'src/bot-draft/home/home-fields';

/**
 * AF3-L (chunk-af3 §3 AF3-L 3): what a release holds. A release is the bot's behaviour as people
 * met it: the chatbot row's behaviour columns, its attached knowledge documents and its exact
 * answers. It never changes once written (a trigger refuses an UPDATE).
 *
 * Safety is never taken from an older release: the safety pack and its version, the pack's rules,
 * the crisis texts, the helpline numbers, the crisis classifier switch, consent and hand-over
 * always come from the bot as it is now (Stop 3: "the safety pack and crisis texts always come from
 * the newest"). An older release only brings back how the bot answers.
 */

/** The chatbot row's columns a release keeps (entity property names). */
export const BEHAVIOUR_COLUMNS = [
  'name',
  'description',
  'answerMode',
  'knowledgeSource',
  'persona',
  'model',
  'settings',
  'privacyLevel',
  'modelChoice',
  'recipe',
  'rules',
  'purpose',
  'purposeNote',
  'knowledgeBook',
] as const;
export type BehaviourColumn = (typeof BEHAVIOUR_COLUMNS)[number];

/** The same columns as the database names them, for the roll back's UPDATE. */
export const COLUMN_NAMES: Readonly<Record<BehaviourColumn, string>> = {
  name: 'name',
  description: 'description',
  answerMode: 'answer_mode',
  knowledgeSource: 'knowledge_source',
  persona: 'persona',
  model: 'model',
  settings: 'settings',
  privacyLevel: 'privacy_level',
  modelChoice: 'model_choice',
  recipe: 'recipe',
  rules: 'rules',
  purpose: 'purpose',
  purposeNote: 'purpose_note',
  knowledgeBook: 'knowledge_book',
};

/** Settings that are safety: always the newest, never an older release's. */
export const SAFETY_SETTING_KEYS = [
  'helplineNumbers',
  'helplineSource',
  'helplineConfirmedAt',
  'crisisPracticalLine',
  'crisisEscalationText',
  'crisisClassifierEnabled',
  'consentRequired',
  'handover',
] as const;

/** Rules that are the safety pack's: always the newest. */
export const SAFETY_RULE_KEYS = ['packChange', 'packRules'] as const;

export type ReleaseConfig = Partial<Record<BehaviourColumn, unknown>>;

export interface ReleaseContent {
  config: ReleaseConfig;
  /** The knowledge documents attached to the bot, sorted. */
  documents: string[];
  /** The exact answers, as stored. */
  exactAnswers: unknown[];
}

/** A release's content from the live row, its documents and its exact answers. */
export function snapshotOf(
  chatbot: Record<string, any>,
  documents: string[],
  exactAnswers: unknown[],
): ReleaseContent {
  const config: ReleaseConfig = {};
  for (const column of BEHAVIOUR_COLUMNS)
    config[column] = chatbot[column] ?? null;
  return {
    config: withoutSafety(config),
    documents: [...new Set(documents)].sort(),
    exactAnswers: Array.isArray(exactAnswers) ? exactAnswers : [],
  };
}

/** The config with its safety parts taken out: a release never carries them forward or back. */
export function withoutSafety(config: ReleaseConfig): ReleaseConfig {
  const out: ReleaseConfig = { ...config };
  if (out.settings && typeof out.settings === 'object') {
    const settings = { ...(out.settings as Record<string, unknown>) };
    for (const key of SAFETY_SETTING_KEYS) delete settings[key];
    out.settings = settings;
  }
  if (out.rules && typeof out.rules === 'object') {
    const rules = { ...(out.rules as Record<string, unknown>) };
    for (const key of SAFETY_RULE_KEYS) delete rules[key];
    out.rules = rules;
  }
  return out;
}

/** Two releases with the same hash answer the same way (safety aside, which is always newest). */
export const contentHash = (content: ReleaseContent): string =>
  versionOf(content);

/**
 * The bot as an older release had it, with today's safety: the release's behaviour columns over
 * the current row, then the current row's safety settings and pack rules on top.
 */
export function overlay<T extends Record<string, any>>(
  current: T,
  config: ReleaseConfig,
): T {
  const out: Record<string, any> = { ...current };
  for (const column of BEHAVIOUR_COLUMNS)
    if (column in config) out[column] = config[column];
  const settings = {
    ...((out.settings as Record<string, unknown>) ?? {}),
  };
  const nowSettings = (current.settings ?? {}) as Record<string, unknown>;
  for (const key of SAFETY_SETTING_KEYS) {
    if (key in nowSettings) settings[key] = nowSettings[key];
    else delete settings[key];
  }
  out.settings = settings;
  const rules = { ...((out.rules as Record<string, unknown>) ?? {}) };
  const nowRules = (current.rules ?? {}) as Record<string, unknown>;
  for (const key of SAFETY_RULE_KEYS) {
    if (key in nowRules) rules[key] = nowRules[key];
    else delete rules[key];
  }
  out.rules = rules;
  return out as T;
}

/** Plain names for what changed between two releases, made by code (RL-2's {what}). */
const PART_NAMES: Readonly<Record<BehaviourColumn, string>> = {
  name: 'name',
  description: 'description',
  answerMode: 'how it answers',
  knowledgeSource: 'knowledge',
  persona: 'tone',
  model: 'model',
  settings: 'replies and limits',
  privacyLevel: 'privacy',
  modelChoice: 'model',
  recipe: 'model settings',
  rules: 'rules',
  purpose: 'purpose',
  purposeNote: 'purpose',
  knowledgeBook: 'knowledge',
};

export function changedParts(
  before: ReleaseContent | null,
  after: ReleaseContent,
): string[] {
  if (!before) return [];
  const parts: string[] = [];
  for (const column of BEHAVIOUR_COLUMNS)
    if (versionOf(before.config[column]) !== versionOf(after.config[column]))
      parts.push(PART_NAMES[column]);
  if (versionOf(before.documents) !== versionOf(after.documents))
    parts.push('sources');
  if (versionOf(before.exactAnswers) !== versionOf(after.exactAnswers))
    parts.push('exact answers');
  return [...new Set(parts)];
}
