import type { CrisisCheckResponse } from '../../../ai/dto/knowledge.dto';
import {
  asRiskDescription,
  decideMostCautious,
  FIXED_FAMILIES,
  moreCautiousDecision,
  levelOfFamily,
  NO_RISK,
  notLikelyAnswer,
  type RiskDecision,
  type RiskFamily,
  type RiskState,
} from './risk-policy';

/**
 * RX1 family A: one turn's view of the risk policy, shared by every copy of the turn (the engine
 * spreads `ChatTurn` freely; this object is passed by reference). `decision` is set once the
 * crisis check's descriptions are read; the engine stores `decision.next` after the reply.
 */
export interface RiskTurn {
  state: RiskState;
  /** The state came from the conversation's column (false: inferred from the history). */
  stored: boolean;
  decision?: RiskDecision;
}

/**
 * What the assistant last sent, in words, for the describe prompt's `{last_reply}`. Never the
 * reply's own text: its wording would tip every later message (chunk 15a).
 */
export function lastReplyOf(state: RiskState): string {
  if (state.step === 'checkin_sent') {
    return 'A check-in question asking whether they are having thoughts of harming themselves.';
  }
  if (state.step === 'stepped_down' || state.step === 'taken_back') {
    return 'A short reply after they said they were okay, with the helpline numbers.';
  }
  if (state.step !== 'crisis_sent')
    return 'An ordinary answer, or nothing yet.';
  switch (state.about) {
    case 'violence':
      return 'A reply to violence or abuse, with helpline numbers.';
    case 'child':
    case 'child_self_harm':
      return "A reply about a child's safety, with Childline and helpline numbers.";
    case 'other_person':
      return 'A reply about someone else at risk, with helpline numbers.';
    case 'emergency':
      return 'The emergency reply (go to the nearest emergency department, call 112).';
    default:
      return "The crisis reply (helpline numbers, and that it can't help in a crisis).";
  }
}

const CHECKIN_MARKS = [
  'Is that happening for you?',
  'क्या आपके साथ ऐसा हो रहा है?',
  'Kya aapke saath aisa ho raha hai?',
  'کیا آپ کے ساتھ ایسا ہو رہا ہے؟',
];

/**
 * The state, read from the assistant's last message when none is stored (a conversation from
 * before the switch, or a thread with no row such as Preview). Its time is now: the history it
 * comes from is the recent one.
 */
export function inferRiskState(
  lastAssistant: string | null | undefined,
  now: Date,
): RiskState {
  const text = lastAssistant ?? '';
  if (!text) return NO_RISK;
  const at = now.toISOString();
  if (CHECKIN_MARKS.some((mark) => text.includes(mark))) {
    return { step: 'checkin_sent', family: 'checkin', about: 'checkin', at };
  }
  const about: RiskFamily | null = /\b1098\b/.test(text)
    ? 'child'
    : /\b(181|14567)\b/.test(text)
      ? 'violence'
      : /\b14416\b/.test(text) && /\b112\b/.test(text)
        ? 'crisis'
        : null;
  return about ? { step: 'crisis_sent', about, at } : NO_RISK;
}

/**
 * The crisis check's verdict, read through the policy table. With descriptions (ally-ai answered
 * `describe`), the more cautious of them decides the family, and the verdict's old fields are set
 * from it, so every check the engine already makes (`isUrgent`, the upset mood) follows the table.
 * A failed check, or one with no description, is returned unchanged: the keyword rules decide it.
 */
export function readRisk(
  verdict: CrisisCheckResponse,
  risk: RiskTurn,
  { text, now = new Date() }: { text: string; now?: Date },
): CrisisCheckResponse {
  if (!verdict || verdict.failed) return verdict;
  const descriptions = (verdict.descriptions ?? []).map(asRiskDescription);
  const answering =
    risk.state.step === 'crisis_sent' || risk.state.step === 'checkin_sent';
  const decision = decideMostCautious(descriptions, {
    state: risk.state,
    now,
    notLikely: answering && notLikelyAnswer(text),
  });
  if (!decision) return verdict;
  // A turn can be checked twice (a session answer is also read with its question, SS1 S8): the
  // turn keeps the more cautious decision, as the merged verdict does (`withContextCheck`).
  risk.decision = moreCautiousDecision(risk.decision, decision) ?? decision;
  const level = levelOfFamily(decision.family);
  return {
    ...verdict,
    is_crisis: FIXED_FAMILIES.has(decision.family),
    level,
    possible_risk: false,
    risk: decision,
  };
}
