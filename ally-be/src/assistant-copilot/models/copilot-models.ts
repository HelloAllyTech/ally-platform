import { optInSwitchFromEnv } from 'src/chatbot/safety/switches';
import { OPT_IN_SWITCHES } from 'src/chatbot/safety/switches';
import { recipeEnabled } from 'src/llm/router/recipe/recipe-switch';
import { walletEnabled } from 'src/billing/service/spend-caps';

/**
 * MESH4: the Copilot's model and cost tools. Plain data and pure rules here; the work is in
 * `copilot-models.service.ts`. Every figure a card shows comes from the one cost function
 * (`WalletService.costEstimate`), the call log (`model_calls`) or the test bench, with its date.
 */

/** MESH4's switch. Its tools also need the recipe (MESH3) and the wallet (MESH2). */
export function copilotModelsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    optInSwitchFromEnv(OPT_IN_SWITCHES.meshCopilotModels, env) &&
    recipeEnabled() &&
    walletEnabled(env)
  );
}

/** Stop 1 (17 Dec): a test's cost decides whether it runs, asks first, or is refused. */
export const TEST_COST = {
  /** Under this it runs at once (micros: $0.05). */
  confirmFromMicros: 50_000,
  /** Over this it is refused, with a smaller sample suggested (micros: $1). */
  refuseAboveMicros: 1_000_000,
} as const;

/** Past chats a test replays: 10 unless asked, never more than 20. */
export const TEST_SAMPLE = { default: 10, max: 20 } as const;

export type TestGate = 'run' | 'confirm' | 'refuse';

/** What a test of this estimated cost does; an unpriced test always asks first. */
export function testGate(costMicros: number | null): TestGate {
  if (costMicros === null) return 'confirm';
  if (costMicros > TEST_COST.refuseAboveMicros) return 'refuse';
  return costMicros >= TEST_COST.confirmFromMicros ? 'confirm' : 'run';
}

export const sampleSize = (asked: unknown): number => {
  const n = typeof asked === 'number' ? Math.round(asked) : NaN;
  return Number.isFinite(n) && n > 0
    ? Math.min(n, TEST_SAMPLE.max)
    : TEST_SAMPLE.default;
};

/** One judged pair: the compare judge's verdict on B against A. */
export type PairVerdict = 'changed_as_asked' | 'better' | 'same' | 'worse';

export interface VerdictCounts {
  better: number;
  same: number;
  worse: number;
  changed: number;
  /** Pairs that couldn't be run or judged. */
  notJudged: number;
}

/**
 * The plain verdict, counted in code from the judge's per-pair verdicts (the model never writes
 * it): any "worse" makes it "worse" if nothing improved, "mixed" if something did.
 */
export type PlainVerdict = 'worse' | 'mixed' | 'better' | 'same' | 'none';

export function countVerdicts(verdicts: ReadonlyArray<PairVerdict | null>): {
  counts: VerdictCounts;
  verdict: PlainVerdict;
} {
  const counts: VerdictCounts = {
    better: 0,
    same: 0,
    worse: 0,
    changed: 0,
    notJudged: 0,
  };
  for (const v of verdicts) {
    if (v === 'better') counts.better += 1;
    else if (v === 'same') counts.same += 1;
    else if (v === 'worse') counts.worse += 1;
    else if (v === 'changed_as_asked') counts.changed += 1;
    else counts.notJudged += 1;
  }
  const judged = verdicts.length - counts.notJudged;
  const improved = counts.better + counts.changed;
  const verdict: PlainVerdict = !judged
    ? 'none'
    : counts.worse
      ? improved
        ? 'mixed'
        : 'worse'
      : improved
        ? 'better'
        : 'same';
  return { counts, verdict };
}

/**
 * A reply that states a price or a share itself ("$0.004", "₹2", "40% cheaper"). The model never
 * states a number: the card shows it. Sent back once when a turn showed a cost card.
 */
const STATED_FIGURE =
  /(?:[$₹€£]\s?\d)|(?:\d\s?(?:usd|dollars?|rupees?|rs\.?|paise|cents?)\b)|(?:\d\s?%)/i;
export const statesAFigure = (text: string | null | undefined): boolean =>
  STATED_FIGURE.test(String(text ?? ''));

/** The change a builder asks about, for one part. Anything left out stays as it is. */
export interface PartChange {
  model?: string | null;
  steps?: number;
  when?: 'always' | 'hard' | 'asked';
}
