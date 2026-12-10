import { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import { fixedCrisisInformation } from '../engine/blocked-notice';
import type { ReplyLanguage } from '../engine/reply-language';
import type { CrisisCheckResponse } from '../../ai/dto/knowledge.dto';

/**
 * Good Bots plan, phase 1, safety fix 1: a crisis check that fails closed.
 *
 * Today a crisis check that fails (both attempts: `AiService.checkWhatsAppCrisis` already retries
 * once inside its 6 s budget) leaves the keyword rules to decide alone, and the AI's answer goes
 * out, with the crisis information added only when the message looks emotional. On a Mental
 * health bot that is the wrong way to fail: the one message the classifier could not judge may be
 * the one that needed it. With the switch on, such a message gets a short safe reply with
 * helplines instead of the AI's answer: never silence, and never an unchecked answer.
 *
 * Behind `ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED` (off by default) until the classifier's failure
 * rate is measured: each check logs `crisis_check_end` with `level: failed` when it fails, and
 * `CrisisClassifierHealth` alerts above 25% in 15 minutes. At today's rate this reply would
 * replace an answer on every failed check, so the rate decides when it is turned on.
 */

/** Only the Mental health pack fails closed. Other health packs keep today's behaviour. */
const FAIL_CLOSED_PACKS: ReadonlySet<string> = new Set([
  SafetyPackId.MENTAL_HEALTH,
]);

/**
 * Whether this turn's answer is replaced by the safe reply: the switch is on, the bot has the
 * Mental health pack and uses the classifier, and the check (after its retry and the keyword
 * fallback) came back failed or not at all, with no crisis found.
 */
export function failsClosed({
  enabled,
  pack,
  classifierOn,
  result,
}: {
  enabled: boolean;
  pack: string | null | undefined;
  classifierOn: boolean;
  result: PromiseSettledResult<CrisisCheckResponse | null>;
}): boolean {
  if (!enabled || !classifierOn) return false;
  if (!FAIL_CLOSED_PACKS.has(String(pack ?? ''))) return false;
  if (result.status === 'rejected') return true;
  const verdict = result.value;
  return Boolean(verdict?.failed && !verdict.is_crisis);
}

// COPY: needs approval (the safe reply's lead; the crisis lines that follow are already approved copy)
const LEAD: Record<ReplyLanguage, string> = {
  en: "I can't reply properly right now. Please try again in a few minutes.",
  hi: 'मैं अभी ठीक से जवाब नहीं दे पा रहा हूँ। कृपया कुछ मिनट बाद फिर से कोशिश करें।',
  'hi-latn':
    'Main abhi theek se jawab nahi de pa raha hoon. Kripya kuch minute baad phir se koshish karein.',
};

/** The safe reply: a short line, then the fixed crisis information (India's lines first in India). */
export function failedCheckReply(
  language: ReplyLanguage,
  helplineNumbers: string | null | undefined,
  india: boolean,
): string {
  const lead = LEAD[language] ?? LEAD.en;
  return `${lead}\n\n${fixedCrisisInformation(helplineNumbers ?? null, language, india)}`;
}
