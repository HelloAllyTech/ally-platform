import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { STRATEGY_BUDGET } from '../constants/strategy-agent.constants';

const round4 = (value: number) => Math.round(value * 10_000) / 10_000;
const UNPRICED = STRATEGY_BUDGET.UNPRICED_USD_PER_1M;

/**
 * Upper bound of one model call: the whole prompt (≈3 chars a token, plus overhead for tool
 * schemas) at the input rate and the full `maxTokens` at the output rate. An unknown model is
 * priced high, so it reserves more, never less (same rule as the PM agent's ledger).
 */
export function estimateCallMaxUsd(
  model: string,
  inputChars: number,
  maxOutputTokens: number,
): number {
  const inputTokens = Math.ceil(inputChars / 3) + 800;
  const priced = computeCostUsd(model, inputTokens, maxOutputTokens);
  if (priced.priced) return round4(priced.costUsd);
  return round4(
    (inputTokens / 1_000_000) * UNPRICED.input +
      (maxOutputTokens / 1_000_000) * UNPRICED.output,
  );
}

/** What a finished call cost, priced the way the budget read-out prices llm_usage. */
export function actualCallUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedTokens = 0,
): number {
  const priced = computeCostUsd(
    model,
    Math.max(0, inputTokens - cachedTokens),
    outputTokens,
    { cacheReadTokens: cachedTokens },
  );
  if (priced.priced) return round4(priced.costUsd);
  return round4(
    (inputTokens / 1_000_000) * UNPRICED.input +
      (outputTokens / 1_000_000) * UNPRICED.output,
  );
}

export interface StrategyReservation {
  id: number;
  maxUsd: number;
}

/** What the tool loop needs from a ledger (structurally the Product Manual's spend gate). */
export interface StrategySpendGate {
  reserve(maxUsd: number): StrategyReservation | null;
  settle(reservation: StrategyReservation, actualUsd: number): void;
  release(reservation: StrategyReservation): void;
}

/**
 * Reserve-before-spend for ONE run (spec §9). The run's cap was reserved against the month when
 * the run started; inside the run, every paid step reserves its worst case here first, and a
 * step that cannot reserve does not run. Settling moves the reservation to spent (the actual,
 * usually lower); releasing returns it. `charge` books spend billed outside llm_usage
 * (analytics_ask, web search fees), which must also fit the cap.
 */
export class StrategyRunLedger implements StrategySpendGate {
  private nextId = 1;
  private readonly open = new Map<number, StrategyReservation>();
  private spentUsd = 0;
  private externalUsd = 0;

  constructor(readonly capUsd: number) {}

  get spent(): number {
    return round4(this.spentUsd + this.externalUsd);
  }

  /** Spend billed outside llm_usage. */
  get external(): number {
    return round4(this.externalUsd);
  }

  /** Model spend (also recorded in llm_usage). */
  get modelSpent(): number {
    return round4(this.spentUsd);
  }

  get reserved(): number {
    let sum = 0;
    for (const r of this.open.values()) sum += r.maxUsd;
    return round4(sum);
  }

  get remainingUsd(): number {
    return round4(Math.max(0, this.capUsd - this.spent - this.reserved));
  }

  reserve(maxUsd: number): StrategyReservation | null {
    const amount = round4(Math.max(0, maxUsd));
    if (amount > this.remainingUsd) return null;
    const reservation = { id: this.nextId++, maxUsd: amount };
    this.open.set(reservation.id, reservation);
    return reservation;
  }

  settle(reservation: StrategyReservation, actualUsd: number): void {
    if (!this.open.delete(reservation.id)) return;
    this.spentUsd += Math.max(0, actualUsd);
  }

  release(reservation: StrategyReservation): void {
    this.open.delete(reservation.id);
  }

  /**
   * Book model spend another process already made (a run on the `ai` engine reports what its calls
   * cost; ally-ai held each call to the cap it was sent). Booked even past the cap: it was spent.
   */
  bookModelSpend(usd: number): void {
    this.spentUsd += Math.max(0, Number.isFinite(usd) ? usd : 0);
  }

  /** Book an external cost if it fits; false (and nothing booked) when it would pass the cap. */
  charge(usd: number): boolean {
    const amount = round4(Math.max(0, usd));
    if (amount > this.remainingUsd) return false;
    this.externalUsd += amount;
    return true;
  }
}
