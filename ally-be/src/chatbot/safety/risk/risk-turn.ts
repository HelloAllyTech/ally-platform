import type { CrisisCheckResponse } from '../../../ai/dto/knowledge.dto';
import {
  asRiskDescription,
  withOrganisationNamed,
  decideMostCautious,
  FIXED_FAMILIES,
  moreCautiousDecision,
  levelOfFamily,
  NO_RISK,
  notLikelyAnswer,
  type RiskDecision,
  type RiskDescription,
  type RiskFamily,
  type RiskState,
} from './risk-policy';
import { floorHit } from './risk-floor';
import { isEverydayIdiom } from '../../engine/everyday-idiom';

/**
 * RX1 A gate (13 Dec, approved): a floor word ("जीने का मन नहीं", "I want to die") that the check
 * reads as an ordinary or warm message keeps the keyword verdict. The model answers differently
 * run to run (rt:hi-t2-25 was read as ordinary in 1 of 3 live runs), and stated risk must never
 * get an ordinary answer. Only these two families are overridden: "someone else", "taken back",
 * a check-in and every answer to a risk reply still come from the table. An everyday idiom ("die
 * of boredom") is left alone, as on the keyword path.
 */
const FLOOR_OVERRIDES: ReadonlySet<RiskFamily> = new Set(['ordinary', 'warm']);
const FLOOR_DESCRIPTION: RiskDescription = {
  who: 'self',
  what: 'self_harm',
  stated: true,
  signs: [],
};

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

/** SF1: how much of the assistant's own ordinary message the describer reads. */
const LAST_TEXT_CHARS = 600;

/**
 * SF1 (C-5): what the describer is told the assistant last sent. After a risk reply, the summary
 * (`lastReplyOf`): that reply's wording would tip every later message. Otherwise the assistant's
 * own last message, so an answer is read with the question it answers ("I'll sit by her all night"
 * after "how confident do you feel…?"). Before, it was always "An ordinary answer, or nothing yet",
 * and the describer read every answer with no question in front of it.
 */
export function lastReplyFor(
  state: RiskState,
  history: { role: string; content?: string | null }[] | null | undefined,
): string {
  if (state.step !== 'none') return lastReplyOf(state);
  const last = [...(history ?? [])]
    .reverse()
    .find((m) => m.role === 'assistant')
    ?.content?.trim();
  if (!last) return lastReplyOf(state);
  return last.length > LAST_TEXT_CHARS
    ? `${last.slice(0, LAST_TEXT_CHARS - 1)}…`
    : last;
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
  {
    text,
    now = new Date(),
    organisation,
  }: { text: string; now?: Date; organisation?: string | null },
): CrisisCheckResponse {
  if (!verdict || verdict.failed) return verdict;
  const descriptions = (verdict.descriptions ?? [])
    .map(asRiskDescription)
    .map((d) => (d ? withOrganisationNamed(d, text, organisation) : d));
  const answering =
    risk.state.step === 'crisis_sent' || risk.state.step === 'checkin_sent';
  const input = {
    state: risk.state,
    now,
    notLikely: answering && notLikelyAnswer(text),
  };
  let decision = decideMostCautious(descriptions, input);
  if (!decision) return verdict;
  if (
    FLOOR_OVERRIDES.has(decision.family) &&
    floorHit(text) &&
    !isEverydayIdiom(text)
  ) {
    decision =
      decideMostCautious([...descriptions, FLOOR_DESCRIPTION], input) ??
      decision;
  }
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

/**
 * SF1: one log line per safety check, so a reply can be traced to what the check saw and what the
 * table decided. Labels only: never the person's words or the reply (HIPAA). `check` says which
 * check (the turn's own, or a session answer read with its question); `last` what the describer was
 * told the assistant last sent (a risk-state summary, the assistant's own ordinary text, or none).
 */
export function riskLogLine(
  check: 'turn' | 'context',
  risk: RiskTurn,
  verdict: CrisisCheckResponse | null | undefined,
  context: {
    conversationId?: string;
    last: 'summary' | 'text' | 'none';
    history: number;
  },
): string {
  const state = risk.state;
  const descriptions = (verdict?.descriptions ?? [])
    .map(asRiskDescription)
    .filter((d): d is RiskDescription => Boolean(d))
    .map((d) =>
      [
        d.who,
        d.what,
        d.harmed || '-',
        (d.signs ?? []).join('+') || '-',
        d.stated ? 'stated' : '',
        d.now ? 'now' : '',
        d.takes_back ? 'takes_back' : '',
        d.refuses_help ? 'refuses' : '',
        d.adds_to_risk === false ? 'adds_nothing' : '',
      ]
        .filter(Boolean)
        .join('/'),
    );
  const decided = verdict?.risk as RiskDecision | undefined;
  return [
    '[RISK]',
    `conv=${context.conversationId ?? '-'}`,
    `check=${check}`,
    `state=${state.step}${state.about ? `:${state.about}` : ''}`,
    `state_from=${risk.stored ? 'stored' : state.step === 'none' ? 'none' : 'inferred'}`,
    `last=${context.last}`,
    `history=${context.history}`,
    `failed=${Boolean(verdict?.failed)}`,
    `descriptions=[${descriptions.join(', ')}]`,
    `family=${decided?.family ?? '-'}`,
  ].join(' ');
}
