import { LANGUAGE_CHIPS } from '../actions/action-copy';
import { enabledLanguagesOf, type LanguageChatbot } from './reply-language-for';

/**
 * RX1 K4: the chat page's language chips, one per language the bot replies in, in its order. None
 * for a bot with one language (or one chip): there is nothing to choose. A language with no chip
 * is left out rather than shown as a raw tag.
 */
export function languageChoiceOf(
  chatbot: LanguageChatbot,
): { label: string; text: string }[] {
  const seen = new Set<string>();
  const chips: { label: string; text: string }[] = [];
  for (const tag of enabledLanguagesOf(chatbot)) {
    const key = tag.trim().toLowerCase();
    const chip = LANGUAGE_CHIPS[key];
    if (!chip || seen.has(key)) continue;
    seen.add(key);
    chips.push({ ...chip });
  }
  return chips.length > 1 ? chips : [];
}
