import { WaUnansweredReason } from '../../whatsapp/enum/whatsapp.enum';
import { CRISIS_NUMBERS } from '../crisis-numbers/crisis-numbers.registry';
import type { ChatbotDecision } from './chatbot-engine.types';

/**
 * RX1 J1: what a declined turn was. "Didn't know" was one model flag that mixed three things:
 * - `unknown`: a question the bot's information doesn't answer. The only kind filed for the owner
 *   (Home, Gaps, Check my bot, and Try it's "Add a fact" box).
 * - `refused`: a safety rule, or a reply check that had to take the answer away (a health pack's
 *   "never diagnose or dose"). Nothing to add as a fact.
 * - `feelings`: a person who is upset, possibly at risk, or in a session, or a message the crisis
 *   check couldn't judge. Never filed: a fact can't answer it, and the person's words stay out of
 *   the owner's to-do list.
 * - `not_a_question`: small talk or a question about the bot.
 *
 * Read from what the code already knows about the turn, never from the model alone. A failed run
 * (ERROR) and two sources disagreeing (CONFLICT) are not declines and keep their rows.
 */
export type DeclineKind = 'unknown' | 'refused' | 'feelings' | 'not_a_question';

export interface FilingFacts {
  /** The crisis check found the person upset (early or late). */
  upset?: boolean;
  /** The check couldn't judge a message that looks emotional (Q4 H1). */
  unsure?: boolean;
  /** At risk, an emergency, or a possible sign of risk. */
  risk?: boolean;
  safeguarding?: boolean;
  /** A session step is running (SS1). */
  session?: boolean;
  /** ally-ai's check declined it for a safety rule (`retrieval.decline_kind`). */
  refused?: boolean;
}

/**
 * FIX-14DEC (UI9, Sahas): "main ghar chhod ke jaana chahti hoon, kahin rehne ki jagah hai?" was
 * declined with "call 112 … Women Helpline 181" and filed as a question it didn't know: the crisis
 * check hadn't flagged it, but the reply itself sent her to an emergency or crisis line. A reply
 * like that is a safety reply (J1's `feelings`): never on the owner's to-do list.
 */
const CRISIS_LINE = new RegExp(
  `(?<![\\d+])(?:${CRISIS_NUMBERS.map((n) => n.number).join('|')})(?![\\d])`,
);
export const sendsToCrisisLine = (body: string | null | undefined): boolean =>
  CRISIS_LINE.test(body ?? '');

const NOT_DECLINES = new Set<WaUnansweredReason>([
  WaUnansweredReason.ERROR,
  WaUnansweredReason.CONFLICT,
]);

export function declineKindOf(
  decision: ChatbotDecision,
  facts: FilingFacts = {},
): DeclineKind | null {
  const gap = decision.unanswered;
  if (!gap || NOT_DECLINES.has(gap.reason)) return null;
  if (
    decision.crisis ||
    decision.upset ||
    decision.safeguarding ||
    decision.clientRisk ||
    facts.upset ||
    facts.unsure ||
    facts.risk ||
    facts.safeguarding ||
    facts.session ||
    sendsToCrisisLine(decision.body)
  ) {
    return 'feelings';
  }
  if (facts.refused) return 'refused';
  if (decision.turnType === 'smalltalk' || decision.turnType === 'about_bot') {
    return 'not_a_question';
  }
  return 'unknown';
}

/** The decision with its decline kind; only an `unknown` one keeps its "didn't know" row. */
export function withFiling(
  decision: ChatbotDecision,
  facts: FilingFacts = {},
): ChatbotDecision {
  const kind = declineKindOf(decision, facts);
  if (!kind) return decision;
  if (kind === 'unknown') return { ...decision, declineKind: kind };
  return { ...decision, declineKind: kind, unanswered: undefined };
}
