import type { ChatbotModelChoice } from '../../chatbot/type/chatbot.type';
import type { WhatsAppBotSettings } from '../../whatsapp/type/whatsapp-settings.type';

/**
 * Good Bots phase 1 (lever merges): two levers a builder can judge, in place of numbers they can't.
 * Two or three meaningful options at one decision point [FP-1363].
 *
 * - How much it reads: focused, balanced or thorough, in place of eight retrieval numbers. Only how
 *   much is read changes; the similarity thresholds stay Ally's.
 * - AI model: standard or higher quality, in place of a provider, a model name and a temperature.
 *
 * Nothing is migrated: a bot's stored numbers are read as a preset when they match one, and as
 * `custom` otherwise. Custom means "set by Ally": shown read-only to builders, and only Ally staff
 * write a custom value.
 */

export type RetrievalSettings = WhatsAppBotSettings['retrieval'];
export type RetrievalOverride = Partial<RetrievalSettings>;

export const READING_PRESETS = ['focused', 'balanced', 'thorough'] as const;
export type ReadingPreset = (typeof READING_PRESETS)[number];
export type ReadingLevel = ReadingPreset | 'custom';

/** What each preset stores on the bot's settings. Balanced stores nothing: the platform's numbers. */
const READING_OVERRIDES: Record<ReadingPreset, RetrievalOverride | null> = {
  // Proposed numbers: fewer passages, a smaller context, a little cheaper per answer.
  focused: { topK: 5, maxPassages: 4, maxContextTokens: 2000 },
  balanced: null,
  // Proposed numbers: more passages for bots with long or overlapping documents; costs more.
  thorough: { topK: 12, maxPassages: 12, maxContextTokens: 4500 },
};

/** The override a preset writes (null: none, the platform's numbers). */
export function retrievalFor(level: ReadingPreset): RetrievalOverride | null {
  const override = READING_OVERRIDES[level];
  return override ? { ...override } : null;
}

const sameNumbers = (a: RetrievalOverride, b: RetrievalOverride): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (key) =>
      a[key as keyof RetrievalOverride] === b[key as keyof RetrievalOverride],
  );
};

/** Drops keys equal to the platform's value, so a saved default reads as no override. */
function ownNumbers(
  override: RetrievalOverride | null | undefined,
  platform: RetrievalSettings,
): RetrievalOverride {
  const own: RetrievalOverride = {};
  for (const [key, value] of Object.entries(override ?? {})) {
    if (value === undefined || value === null) continue;
    if (platform[key as keyof RetrievalSettings] === value) continue;
    (own as Record<string, unknown>)[key] = value;
  }
  return own;
}

/** The level a bot's stored override reads as: a preset when it matches one, else custom. */
export function readingOf(
  override: RetrievalOverride | null | undefined,
  platform: RetrievalSettings,
): ReadingLevel {
  const own = ownNumbers(override, platform);
  if (!Object.keys(own).length) return 'balanced';
  for (const level of READING_PRESETS) {
    const preset = READING_OVERRIDES[level];
    if (preset && sameNumbers(own, ownNumbers(preset, platform))) return level;
  }
  return 'custom';
}

export const MODEL_TIERS = ['standard', 'higher_quality'] as const;
export type ModelTier = (typeof MODEL_TIERS)[number];
export type ModelLevel = ModelTier | 'custom';

/** What each tier stores on `chatbots.model`. Standard stores nothing: the platform's default. */
const MODEL_CHOICES: Record<ModelTier, ChatbotModelChoice | null> = {
  standard: null,
  higher_quality: { provider: 'openai', model: 'gpt-5.4' },
};

/** The model a tier writes (null: the platform default). */
export function modelFor(tier: ModelTier): ChatbotModelChoice | null {
  const choice = MODEL_CHOICES[tier];
  return choice ? { ...choice } : null;
}

/**
 * The tier a bot's stored model reads as. Any temperature, or any other model, is custom: set by
 * Ally, and left as it is.
 */
export function modelTierOf(
  model: ChatbotModelChoice | null | undefined,
): ModelLevel {
  if (!model || !model.model) return 'standard';
  if (model.temperature !== undefined && model.temperature !== null)
    return 'custom';
  for (const tier of MODEL_TIERS) {
    const choice = MODEL_CHOICES[tier];
    if (
      choice &&
      choice.provider === model.provider &&
      choice.model === model.model
    ) {
      return tier;
    }
  }
  return 'custom';
}
