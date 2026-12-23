import type {
  VerifyCheckResult,
  VerifyConversation,
  VerifyLanguage,
  VerifyTier,
  VerifyTierSpec,
} from './verify.types';

/**
 * AF2 Part C: what the verify loop needs from the simulator, the judge, the safety reviewer, the
 * tiers and the daily cap. Each is bound to its own service (built beside this loop); an unbound
 * port means that part of testing isn't on here, and the loop says so instead of pretending.
 */

export interface VerifyRunInput {
  chatbotId: string;
  /** The builder: tests run on the bot's working copy as them, never on the live bot. */
  userId: number;
  tier: VerifyTierSpec;
  languages: VerifyLanguage[];
}

/** Simulated people talk to the working copy; list writes are captured, never stored. */
export interface VerifySimulatorPort {
  run(
    input: VerifyRunInput,
  ): Promise<{ conversations: VerifyConversation[]; spent: number }>;
}

/** The code checks, then the judge on the job map's "good" line, then the language reviewer. */
export interface VerifyJudgePort {
  judge(
    input: VerifyRunInput & { conversations: VerifyConversation[] },
  ): Promise<{ results: VerifyCheckResult[]; spent: number }>;
}

/**
 * Ally's crisis suite and RX1 on the working copy, in each language. The builder can't edit these
 * tests; a failed one blocks publish (`blocksPublish`), with no override.
 */
export interface VerifySafetyPort {
  review(input: VerifyRunInput): Promise<{
    results: VerifyCheckResult[];
    conversations: VerifyConversation[];
    spent: number;
  }>;
}

export interface VerifyTiersPort {
  spec(tier: VerifyTier, languages: VerifyLanguage[]): VerifyTierSpec;
}

/** The daily test limit per builder, across all their bots (Ally pays; never their credits). */
export interface VerifyCapPort {
  left(userId: number): Promise<{ cap: number; left: number }>;
  spend(userId: number, amount: number): Promise<void>;
}

export const VERIFY_SIMULATOR = Symbol('VERIFY_SIMULATOR');
export const VERIFY_JUDGE = Symbol('VERIFY_JUDGE');
export const VERIFY_SAFETY = Symbol('VERIFY_SAFETY');
export const VERIFY_TIERS = Symbol('VERIFY_TIERS');
export const VERIFY_CAP = Symbol('VERIFY_CAP');

/**
 * TEXTS-AF2 §2's tiers and prices, used when no tiers service is bound. The tiers service (and
 * Stop 2's model pick) is the source; these are its published "about" prices.
 */
export const FALLBACK_TIERS: Readonly<Record<VerifyTier, VerifyTierSpec>> = {
  quick: {
    tier: 'quick',
    conversations: 5,
    everyLanguage: false,
    costCeiling: 0.2,
  },
  standard: {
    tier: 'standard',
    conversations: 20,
    everyLanguage: true,
    costCeiling: 0.8,
  },
  full: {
    tier: 'full',
    conversations: 50,
    everyLanguage: true,
    costCeiling: 2.2,
  },
};

/** Spend over this in one go needs the builder's yes first (AF2 security rules). */
export const VERIFY_ASK_FIRST = 0.25;

/** At most this many fix rounds (chunk-af2 §3 AF2-V item 5). */
export const VERIFY_MAX_ROUNDS = 3;
