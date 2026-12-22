import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { bareModelId } from '../router/openrouter-model';

/** What one model call cost, and where the figure came from. */
export interface CallPrice {
  usd: number | null;
  /** `openrouter`: its own figure in the response; `price_table`: tokens × our price. */
  source: 'openrouter' | 'price_table' | null;
}

/**
 * RO1 E (M12-9, M12-10): the one per-call price. The call log, the ledger's routed rule and the
 * test bench's estimate all read it, so an estimate and the real cost can't disagree on price.
 *
 * - OpenRouter's own figure (`usage.cost`) wins when it is a real one.
 * - A zero from OpenRouter for a call that used tokens is not a price (M12-9 recorded routed
 *   calls at $0): the tokens are priced from our table instead.
 * - Neither: no price (null), never $0. The hourly router check alerts on it.
 */
export function priceModelCall(call: {
  reportedUsd?: number | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedTokens?: number | null;
}): CallPrice {
  const input = Math.max(0, call.inputTokens ?? 0);
  const output = Math.max(0, call.outputTokens ?? 0);
  const tokens = input + output;
  const reported = call.reportedUsd;
  if (
    typeof reported === 'number' &&
    Number.isFinite(reported) &&
    reported >= 0 &&
    (reported > 0 || tokens === 0)
  ) {
    return { usd: reported, source: 'openrouter' };
  }
  if (call.model && tokens > 0) {
    const { costUsd, priced } = computeCostUsd(
      bareModelId(call.model),
      input,
      output,
      { cacheReadTokens: call.cachedTokens ?? undefined },
    );
    if (priced) return { usd: costUsd, source: 'price_table' };
  }
  return { usd: null, source: null };
}

/**
 * The ledger's side of the same rule: whether OpenRouter's reported cost (micro-dollars) stands
 * as the price of a routed call. A zero for a call that used tokens does not.
 */
export function reportedCostStands(
  reportedMicros: number | null | undefined,
  inputTokens?: number | null,
  outputTokens?: number | null,
): boolean {
  if (typeof reportedMicros !== 'number' || !Number.isFinite(reportedMicros))
    return false;
  if (reportedMicros < 0) return false;
  return (
    reportedMicros > 0 ||
    Math.max(0, inputTokens ?? 0) + Math.max(0, outputTokens ?? 0) === 0
  );
}
