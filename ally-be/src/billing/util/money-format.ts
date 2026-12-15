import { microsToUsd } from './pricing.util';

/**
 * MESH2 decision 6: every amount a builder reads is in dollars, as Credits shows today, and the
 * currency lives HERE only, so ₹ can be added later in one place (with a rate and "about").
 */
export const BUILDER_CURRENCY = {
  code: 'USD',
  symbol: '$',
} as const;

/** "$4.20" (or "$0.0042" below a cent, so a small cost never reads as $0.00). */
export function formatMoney(micros: number): string {
  const usd = microsToUsd(Number(micros) || 0);
  const digits = usd !== 0 && Math.abs(usd) < 0.01 ? 4 : 2;
  return `${BUILDER_CURRENCY.symbol}${usd.toFixed(digits)}`;
}
