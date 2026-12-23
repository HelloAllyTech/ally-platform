import type {
  VerifyCheckResult,
  VerifyFix,
  VerifyLanguage,
  VerifyTier,
} from './verify.types';

/** One test round as the loop keeps it: counts, the failing checks, what it cost. */
export interface VerifyRoundRecord {
  round: number;
  tier: VerifyTier;
  conversations: number;
  languages: VerifyLanguage[];
  passed: number;
  failed: number;
  notRated: number;
  /** The failing checks' plain words, to compare rounds and to say what a fix is for. */
  failing: string[];
  spent: number;
  at: string;
}

/** Why the loop stopped fixing (FX-4, FX-5), or that every check passed. */
export type VerifyStop = 'all_passed' | 'improved_nothing' | 'three_rounds';

/**
 * The verify loop's state on the person's Copilot session (`metadata.verifyRun`), beside the
 * plan (`botPlan`). No migration: the session's metadata already holds the Copilot's state.
 */
export interface VerifyState {
  bot: string;
  tier: VerifyTier;
  /** Tests run so far: the first after the build, then one after each fix round. */
  rounds: VerifyRoundRecord[];
  /** The latest round's results, whole (the evidence card reads these). */
  results: VerifyCheckResult[];
  /** Each conversation's language, so a safety failure can say where it failed. */
  languageOf: Record<string, VerifyLanguage>;
  fixes: VerifyFix[];
  stopped: VerifyStop | null;
  /** The plan's start (or the first test's): receipts after it are this build's. */
  since: string;
  spent: number;
  /** The builder chose not to test (EV-13). */
  skipped?: boolean;
}

export const VERIFY_STATE_KEY = 'verifyRun';

export const verifyStateOf = (
  metadata: Record<string, any> | null | undefined,
): VerifyState | null =>
  metadata?.[VERIFY_STATE_KEY] && typeof metadata[VERIFY_STATE_KEY] === 'object'
    ? (metadata[VERIFY_STATE_KEY] as VerifyState)
    : null;

/** A round is better when fewer checks fail; the same or more is "improved nothing" (FX-4). */
export function roundImproved(
  previous: VerifyRoundRecord | undefined,
  next: VerifyRoundRecord,
): boolean {
  if (!previous) return true;
  return next.failed < previous.failed;
}

/** Whether the loop may run another fix round after `rounds`, and if not, why. */
export function nextStep(
  rounds: VerifyRoundRecord[],
  maxRounds: number,
): { kind: 'fix'; round: number } | { kind: 'stop'; why: VerifyStop } {
  const last = rounds[rounds.length - 1];
  if (!last || last.failed === 0) return { kind: 'stop', why: 'all_passed' };
  const fixRoundsDone = rounds.length - 1;
  if (rounds.length > 1 && !roundImproved(rounds[rounds.length - 2], last))
    return { kind: 'stop', why: 'improved_nothing' };
  if (fixRoundsDone >= maxRounds) return { kind: 'stop', why: 'three_rounds' };
  return { kind: 'fix', round: fixRoundsDone + 1 };
}
