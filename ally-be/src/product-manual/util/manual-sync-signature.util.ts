import { createHmac, timingSafeEqual } from 'crypto';
import { MANUAL_SYNC_REPLAY_WINDOW_MS } from '../constants/manual-sync.constants';

/** `sha256=<hex hmac>` of the raw request body. */
export function signSyncBody(rawBody: Buffer | string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/** Constant-time check of the signature header. False when either side is missing. */
export function verifySyncSignature(
  rawBody: Buffer | undefined,
  header: string | string[] | undefined,
  secret: string | undefined,
): boolean {
  if (!rawBody || typeof header !== 'string' || !header || !secret) {
    return false;
  }
  const expected = Buffer.from(signSyncBody(rawBody, secret));
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** True when the sender's clock is within the replay window of ours. */
export function withinReplayWindow(
  timestamp: unknown,
  now: number = Date.now(),
): boolean {
  const ms =
    typeof timestamp === 'number' ? timestamp : Date.parse(String(timestamp));
  return (
    Number.isFinite(ms) && Math.abs(now - ms) <= MANUAL_SYNC_REPLAY_WINDOW_MS
  );
}
