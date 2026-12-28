import {
  APPROVED_SAFETY_LANGUAGES,
  fixedLanguageOf,
  type FixedLanguage,
  languageSource,
  messageLanguageOf,
  PENDING_SAFETY_LANGUAGES,
} from '../engine/reply-language';

export {
  APPROVED_SAFETY_LANGUAGES,
  fixedLanguageOf,
  type FixedLanguage,
  messageLanguageOf,
  PENDING_SAFETY_LANGUAGES,
};
import { LANGUAGE_REGISTRY } from './language-registry';
import {
  enabledLanguagesOf,
  replyLanguageFor,
  type LanguageChatbot,
} from './reply-language-for';
import { safetySettingsOf } from '../safety/safety-settings';

/**
 * FX20 A1 (T20-2, TR-2): the one place a turn's language is decided, for every fixed text.
 *
 * 1. `messageLanguageOf`: the language the person wrote in, from the message itself (or their last
 *    message that had one, FX15 B-C6): the script first (Urdu, Kannada, Tamil, Telugu, Bengali…),
 *    then Marathi words inside Devanagari, then Hinglish or English words, then the stored locale.
 * 2. `turnLanguage`: that language if the bot lists it (its exact form: a Hinglish writer to a bot
 *    that lists Hindi stays Hinglish), else the bot's first language.
 * 3. `fixedTextLanguage`: the language a fixed text goes out in. A language whose safety texts are
 *    approved gets its own; any other gets **English with the numbers**, never a different Indian
 *    language. Before this, every fixed text read `replyLanguageOf`, which took any Devanagari for
 *    Hindi, so a Marathi writer got Hindi crisis, hand-over and "no one is available" texts.
 */

const base = (tag: string) => tag.trim().toLowerCase().split('-')[0];

export interface TurnLanguageInput {
  text: string | null | undefined;
  /** Earlier messages, for a message with no language of its own. */
  history?: ReadonlyArray<{ role: string; content?: string | null }>;
  /** The person's stored locale or the model's tag. */
  locale?: string | null;
  /** The bot, for the languages it lists. Without one, the person's language as written. */
  chatbot?: LanguageChatbot | null;
}

/** A1: the turn's language: the person's, if the bot lists it; else the bot's first language. */
export function turnLanguage(input: TurnLanguageInput): string {
  const source = languageSource(input.text ?? '', input.history ?? []);
  const detected = messageLanguageOf(source, input.locale);
  // Only a bot that lists its languages narrows them: one that never set any (a v1 bot, an old
  // draft) would otherwise answer every Hindi writer in English.
  if (!input.chatbot || !listsLanguages(input.chatbot)) return detected ?? 'en';
  const chosen = replyLanguageFor(input.chatbot, detected);
  // Same language, the person's own form: a Hinglish writer to a bot listing Hindi stays Hinglish.
  return detected && base(chosen) === base(detected) ? detected : chosen;
}

/** A1 + A2: the language a fixed text goes out in for this turn. */
export function fixedTextLanguage(input: TurnLanguageInput): FixedLanguage {
  return fixedLanguageOf(turnLanguage(input));
}

/** Every registry code is either approved or pending review (the A2 guard reads this). */
export function unaccountedSafetyLanguages(): string[] {
  return LANGUAGE_REGISTRY.map((e) => e.code).filter(
    (code) =>
      !APPROVED_SAFETY_LANGUAGES[code] && !PENDING_SAFETY_LANGUAGES[code],
  );
}

/** Whether the bot lists its languages itself (published list or persona), not the default. */
export function listsLanguages(chatbot: LanguageChatbot): boolean {
  const published = safetySettingsOf(
    chatbot.settings as never,
  ).enabledLanguages;
  const persona = chatbot.persona?.languages;
  return (
    ((Array.isArray(published) && published.length > 0) ||
      (Array.isArray(persona) &&
        persona.some((l) => typeof l === 'string' && l.trim()))) &&
    enabledLanguagesOf(chatbot).length > 0
  );
}
