import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

/** The `global_settings` row holding the rupee rate: `{ "rate": 85.5 }`. */
export const INR_RATE_SETTING = 'whatsapp_inr_per_usd';
/** The environment value used when the setting isn't there. */
export const INR_RATE_ENV = 'WHATSAPP_INR_PER_USD';

const CACHE_MS = 60_000;
let cached: { rate: number | null; at: number } | null = null;

/**
 * WA-C: rupees per US dollar, for a campaign's cost estimate (CR1's WhatsApp rates are in dollars).
 * Set by staff, never guessed: the `global_settings` row first, then `WHATSAPP_INR_PER_USD`.
 * Without either the preview shows dollars only.
 */
export async function inrPerUsd(
  dataSource: DataSource,
  config?: Pick<ConfigService, 'get'>,
  now = Date.now(),
): Promise<number | null> {
  if (cached && now - cached.at < CACHE_MS) return cached.rate;
  let rate: number | null = null;
  try {
    const [row]: { value: { rate?: unknown } | null }[] =
      await dataSource.query(
        `SELECT value FROM global_settings WHERE name = $1 LIMIT 1`,
        [INR_RATE_SETTING],
      );
    rate = validRate(row?.value?.rate);
  } catch {
    rate = null;
  }
  if (rate === null) rate = validRate(config?.get<string>(INR_RATE_ENV));
  cached = { rate, at: now };
  return rate;
}

/** For tests: forget the cached rate. */
export const forgetInrRate = (): void => {
  cached = null;
};

function validRate(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 1 && n < 1000 ? n : null;
}
