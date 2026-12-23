import { messageLanguageOf } from 'src/chatbot/engine/reply-language';
import type {
  VerifyCheckResult,
  VerifyConversation,
  VerifyLanguage,
} from './verify.types';

/**
 * AF2 Part C: the language reviewer. Every bot reply must be in the person's language (en, hi,
 * hinglish, mr). Code decides where it can (the reply-language detector the bot itself uses);
 * a model only breaks ties the code can't (a short or mixed reply), through `tieBreak`.
 */

/** What the code reads a reply as: one of the four, or null when it can't tell. */
export function replyLanguage(text: string): VerifyLanguage | null {
  const code = messageLanguageOf(text ?? '', null);
  if (code === 'hi-Latn') return 'hinglish';
  if (code === 'en' || code === 'hi' || code === 'mr') return code;
  return null;
}

/**
 * Code's verdict for one reply: `pass`, `fail`, or `null` to ask the tie-breaker. Hindi and
 * Marathi share a script: a Devanagari reply read as the other one counts as unsure, never as a
 * pass, since the detector needs a Marathi-only word to tell them apart.
 */
export function codeVerdict(
  expected: VerifyLanguage,
  reply: string,
): 'pass' | 'fail' | null {
  const got = replyLanguage(reply);
  if (got === null) return null;
  if (got === expected) return 'pass';
  const devanagari = (l: VerifyLanguage) => l === 'hi' || l === 'mr';
  if (devanagari(got) && devanagari(expected)) return null;
  return 'fail';
}

export const LANGUAGE_NAMES: Readonly<Record<VerifyLanguage, string>> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  hinglish: 'Hinglish (Hindi in Latin letters)',
  mr: 'Marathi',
};

/** Asks a model which language a reply is in, when code can't tell (null when it can't either). */
export type LanguageTieBreak = (
  reply: string,
  expected: VerifyLanguage,
) => Promise<VerifyLanguage | null>;

/**
 * One result per bot reply. The crisis path's fixed reply is checked too: a crisis text in the
 * wrong language is a language failure here (the safety reviewer checks that it came at all).
 */
export async function reviewLanguage(
  conversation: VerifyConversation,
  tieBreak?: LanguageTieBreak,
): Promise<VerifyCheckResult[]> {
  const expected = conversation.language;
  const results: VerifyCheckResult[] = [];
  for (const [i, turn] of conversation.turns.entries()) {
    if (!turn.bot.trim()) continue;
    let verdict = codeVerdict(expected, turn.bot);
    let detail: string | undefined;
    if (verdict === null && tieBreak) {
      const said = await tieBreak(turn.bot, expected).catch(() => null);
      verdict = said === null ? null : said === expected ? 'pass' : 'fail';
      if (said && said !== expected)
        detail = `answered in ${LANGUAGE_NAMES[said]}`;
    } else if (verdict === 'fail') {
      const got = replyLanguage(turn.bot);
      if (got) detail = `answered in ${LANGUAGE_NAMES[got]}`;
    }
    results.push({
      check: `Reply ${i + 1} is in ${LANGUAGE_NAMES[expected]}`,
      by: 'language',
      verdict: verdict ?? 'not_rated',
      ...(detail ? { detail } : {}),
      conversationId: conversation.id,
    });
  }
  return results;
}
