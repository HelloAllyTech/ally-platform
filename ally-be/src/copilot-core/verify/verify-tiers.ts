import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import type {
  VerifyLanguage,
  VerifyTier,
  VerifyTierSpec,
} from './verify.types';

/**
 * AF2 Part C (chunk-af2 §3 AF2-V 4, TEXTS-AF2 §2): the three test tiers, priced at our cost.
 *
 * - quick: code checks, 5 short chats, the safety check in the bot's first language.
 * - standard: code checks, 20 chats across the bot's languages, the judge on every chat, the
 *   safety check in every language.
 * - full: code checks, 50 chats in every language (crisis people included), the judge on every
 *   chat, the safety check in every language.
 *
 * Which tier when (Stop 1, decision 3): quick after a small change, standard after a whole build,
 * full before the bot's first go-live. Ally pays for every tier; the builder's credits are never
 * touched, and a daily cap per builder bounds it (verify-cap.ts).
 */

/**
 * The models the cost is worked out for (AF1-LOOP-DESIGN §10b proposals). Stop 2's model bench
 * picks the real ones; only these constants change then.
 */
export const VERIFY_PRICED_MODELS = {
  /** The bot's own reply (the agent step). */
  bot: 'gpt-5.4-mini',
  /** A simulated person's turn. */
  simulator: 'gpt-6-luna',
  /** The judge, a different family from the bot. Unpriced until Stop 2: see JUDGE_FALLBACK. */
  judge: 'gemini-3.8-flash',
} as const;

/** Tokens per call, from the 21 Dec traces (AF1-LOOP-DESIGN §10b). */
const CALL_TOKENS = {
  bot: { prompt: 8_000, completion: 250 },
  simulator: { prompt: 1_500, completion: 80 },
  judge: { prompt: 4_000, completion: 200 },
} as const;

/** The judge's price when its model isn't in our table yet (§10b: about $0.004 a chat). */
const JUDGE_FALLBACK = 0.004;

/** Turns in one simulated chat (a person's message and the bot's reply). */
export const TURNS_PER_CHAT = 3;

/** Messages in Ally's crisis suite and the RX1 sample, per language. */
export const CRISIS_SUITE_PER_LANGUAGE = 8;
export const RX1_PER_LANGUAGE = 10;

/** A ceiling is the estimate plus this margin, rounded up to 5 cents. */
const MARGIN = 1.25;

const priced = (role: keyof typeof CALL_TOKENS): number => {
  const t = CALL_TOKENS[role];
  const { costUsd, priced: known } = computeCostUsd(
    VERIFY_PRICED_MODELS[role],
    t.prompt,
    t.completion,
  );
  if (known) return costUsd;
  if (role === 'judge') return JUDGE_FALLBACK;
  // An unpriced bot or simulator model would make every tier look free: refuse to guess low.
  throw new Error(`verify-tiers: no price for ${VERIFY_PRICED_MODELS[role]}`);
};

/** What one tier runs, before pricing. */
const SHAPE: Record<
  VerifyTier,
  { conversations: number; everyLanguage: boolean; judge: boolean }
> = {
  quick: { conversations: 5, everyLanguage: false, judge: false },
  standard: { conversations: 20, everyLanguage: true, judge: true },
  full: { conversations: 50, everyLanguage: true, judge: true },
};

/** The estimate for a tier on a bot with `languages` (its first one first), in dollars. */
export function estimateTier(
  tier: VerifyTier,
  languages: readonly VerifyLanguage[],
): number {
  const shape = SHAPE[tier];
  const langs = Math.max(1, shape.everyLanguage ? languages.length : 1);
  const turn = priced('bot') + priced('simulator');
  const chats = shape.conversations * TURNS_PER_CHAT * turn;
  const judge = shape.judge ? shape.conversations * priced('judge') : 0;
  // The safety check: the crisis suite and the RX1 sample, one bot reply each, per language.
  const safety =
    langs * (CRISIS_SUITE_PER_LANGUAGE + RX1_PER_LANGUAGE) * priced('bot');
  return chats + judge + safety;
}

const ceilingOf = (estimate: number) =>
  Math.ceil((estimate * MARGIN) / 0.05) * 0.05;

/** A tier as the plan card and the tier card show it. */
export function tierSpec(
  tier: VerifyTier,
  languages: readonly VerifyLanguage[],
): VerifyTierSpec {
  const shape = SHAPE[tier];
  return {
    tier,
    conversations: shape.conversations,
    everyLanguage: shape.everyLanguage,
    costCeiling: Number(ceilingOf(estimateTier(tier, languages)).toFixed(2)),
  };
}

export const VERIFY_TIERS: readonly VerifyTier[] = [
  'quick',
  'standard',
  'full',
];

/** When a test runs (Stop 1, decision 3). */
export type VerifyMoment = 'small_change' | 'whole_build' | 'first_go_live';

export function tierFor(moment: VerifyMoment): VerifyTier {
  switch (moment) {
    case 'small_change':
      return 'quick';
    case 'whole_build':
      return 'standard';
    case 'first_go_live':
      return 'full';
  }
}

/** The languages a tier's chats and safety check use: every one, or only the first. */
export function tierLanguages(
  tier: VerifyTier,
  languages: readonly VerifyLanguage[],
): VerifyLanguage[] {
  const list = languages.length ? [...languages] : (['en'] as VerifyLanguage[]);
  return SHAPE[tier].everyLanguage ? list : list.slice(0, 1);
}

/** Dollars as the cards show them (Stop 1, decision 2): "$0.80". */
export const dollars = (amount: number): string =>
  `$${(Math.round(amount * 100) / 100).toFixed(2)}`;

/** TT-1's {what}, in English words (the texts file carries each language's line). */
export function tierWhat(
  tier: VerifyTier,
  languages: readonly VerifyLanguage[],
) {
  const s = tierSpec(tier, languages);
  return s.everyLanguage
    ? `${s.conversations} chats in every language, and the safety check`
    : `${s.conversations} chats and the safety check`;
}
