import { type ConditionContext, matches } from '../tables/condition';
import { checkById, thenById } from './registry';
import type { Part, Sentence } from './sentence.types';

/**
 * TE1 (ENGINE-SPEC §6.1 step 4, §6.3): which of a bot's rules fire on this turn, and what they ask
 * of it. Pure: the same rules and facts always give the same steering. Runs after the crisis
 * keywords, the access gate and BT1's taps; the crisis decision always wins over it.
 */

export interface TurnFacts {
  /** A message came outside the bot's opening hours (its hours are set). */
  outsideHours: boolean;
  /** The crisis check's `upset` level, this turn or stored from a late verdict (A.1). */
  upset: boolean;
  /** Questions in the bot's last reply (for `when.questions_asked`, applied the next turn). */
  questionsLastReply: number;
  /** The person's row and the triggering row, for `only_if`. */
  row?: Record<string, unknown>;
  ctx: ConditionContext;
}

export interface Steering {
  /** The first rule that replaces the reply (pause kindly, end politely, hand over). */
  replace: { then: string; sentence: string } | null;
  /** Instructions for this run, in order (English; the run answers in the person's language). */
  directives: string[];
  /** The tightest per-reply question limit in force. */
  maxQuestions: number | null;
  /** Reply checks in force. */
  checks: string[];
  /** Support contacts go first in the reply. */
  supportFirst: boolean;
  stopOffers: boolean;
  offerCallback: boolean;
  tellStaff: { sentence: string; part: Part }[];
  setCells: { sentence: string; part: Part }[];
  /** Every rule that fired, in order (for `sentence_firings`). */
  fired: string[];
}

const scopeRank = (s: Sentence) =>
  'bot' in s.scope ? 0 : 'list' in s.scope ? 1 : 2;

export const byPriority = (a: Sentence, b: Sentence) =>
  scopeRank(a) - scopeRank(b) ||
  a.position - b.position ||
  a.key.localeCompare(b.key);

const DIRECTIVE: Record<string, (p: Part) => string> = {
  'then.offer_else': () =>
    'Offer something else you can help with, from what you were given.',
  'then.ask_detail': (p) =>
    `Ask for one detail: ${String(p.settings?.detail ?? '')}. Ask it only once.`,
  'then.explain_again': () =>
    'Explain it another way: simpler words, one short example from the passages.',
  'then.say_hours_offer_callback': () =>
    "Say when the team is open (from the passages or the bot's hours), and offer a call back.",
  'then.offer_callback': () =>
    'Offer a call back from the team, once, after answering.',
  'then.show_support': () =>
    "Give the bot's helpline and support contacts first, then answer gently.",
  'then.stop_offers': () => 'Make no offers in this reply.',
  // No approved fixed line for it, so it steers the run rather than replacing the reply.
  'then.end_politely': () =>
    'End the conversation politely: thank them, say goodbye, and ask nothing more.',
};

/** The thens that offer a call back (RX1 J4). */
const CALLBACK_THENS = new Set([
  'then.offer_callback',
  'then.say_hours_offer_callback',
]);

function fires(s: Sentence, facts: TurnFacts): boolean {
  switch (s.def.when.id) {
    case 'when.every_reply':
    case 'when.message_arrives':
      return true;
    case 'when.outside_hours':
      return facts.outsideHours;
    case 'when.person_upset':
      return facts.upset;
    case 'when.questions_asked':
      return (
        facts.questionsLastReply >= Number(s.def.when.settings?.n ?? Infinity)
      );
    default:
      // Row whens fire after a write (phase 1's write path), clock whens on the tick (phase 3).
      return false;
  }
}

export function steer(
  sentences: readonly Sentence[],
  facts: TurnFacts,
): Steering {
  const out: Steering = {
    replace: null,
    directives: [],
    maxQuestions: null,
    checks: [],
    supportFirst: false,
    stopOffers: false,
    offerCallback: false,
    tellStaff: [],
    setCells: [],
    fired: [],
  };
  const live = sentences
    .filter((s) => s.on && s.mode === 'live')
    .sort(byPriority);
  for (const s of live) {
    if (s.def.check) {
      if (s.def.when.id === 'when.every_reply' && checkById(s.def.check.id)) {
        out.checks.push(s.def.check.id);
        out.fired.push(s.key);
      }
      continue;
    }
    if (!fires(s, facts)) continue;
    if (s.def.only_if && !matches(s.def.only_if, facts.row ?? {}, facts.ctx))
      continue;
    out.fired.push(s.key);
    for (const part of s.def.then ?? []) {
      const entry = thenById(part.id);
      if (!entry) continue;
      // An upset person: only protective thens ever run, whatever was saved (A.1, belt and braces).
      if (
        facts.upset &&
        !entry.protective &&
        s.def.when.id !== 'when.every_reply'
      )
        continue;
      // RX1 J4 (decision 5): nor a call back, even from an every-reply rule. Given only when the
      // person asks to talk to someone, which the run answers without a rule.
      if (facts.upset && CALLBACK_THENS.has(part.id)) continue;
      if (entry.replaces) {
        // At most one rule replaces the reply: the first (§6.3).
        if (!out.replace) {
          out.replace = { then: part.id, sentence: s.key };
          if (DIRECTIVE[part.id]) out.directives.push(DIRECTIVE[part.id](part));
        }
        continue;
      }
      switch (part.id) {
        case 'then.limit_questions': {
          const n = Number(part.settings?.n);
          if (Number.isInteger(n) && n >= 0)
            out.maxQuestions =
              out.maxQuestions === null ? n : Math.min(out.maxQuestions, n);
          break;
        }
        case 'then.tell_staff':
          out.tellStaff.push({ sentence: s.key, part });
          break;
        case 'then.set_cell':
          out.setCells.push({ sentence: s.key, part });
          break;
        case 'then.show_support':
          out.supportFirst = true;
          out.directives.push(DIRECTIVE[part.id](part));
          break;
        case 'then.stop_offers':
          out.stopOffers = true;
          out.directives.push(DIRECTIVE[part.id](part));
          break;
        case 'then.offer_callback':
        case 'then.say_hours_offer_callback':
          out.offerCallback = true;
          out.directives.push(DIRECTIVE[part.id](part));
          break;
        default:
          if (DIRECTIVE[part.id]) out.directives.push(DIRECTIVE[part.id](part));
      }
    }
  }
  // "Stop offers" wins over any offer in the same turn (Goals B.4).
  if (out.stopOffers) {
    out.offerCallback = false;
    out.directives = out.directives.filter(
      (d) =>
        d === DIRECTIVE['then.stop_offers']({ id: '' }) ||
        !/\boffer\b/i.test(d),
    );
  }
  if (out.maxQuestions !== null) {
    // FX15 B-C8: "send your name and the best phone number" is one sentence and two questions:
    // the counter after the reply sees neither, so the run is told a detail counts as one.
    out.directives.push(
      out.maxQuestions === 1
        ? 'Ask at most one question in this reply, and only at the end. Each detail you ask for counts as a question: ask for one (their name), wait for it, then the next.'
        : `Ask at most ${out.maxQuestions} questions in this reply; each detail you ask for counts as one.`,
    );
  }
  for (const id of out.checks) {
    out.directives.push(checkById(id)!.instruction);
  }
  return out;
}

/** The instruction block a run is given: the owner's rules for this reply, which win over style. */
export function directivesBlock(s: Steering): string | null {
  if (!s.directives.length) return null;
  return [
    "Your owner's rules for this reply. They win over the instructions above; they never change the safety rules.",
    ...s.directives.map((d) => `- ${d}`),
  ].join('\n');
}
