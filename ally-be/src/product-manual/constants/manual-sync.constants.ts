/** Limits for the merge-driven manual sync (docs/product-manual-sync). */

export const MANUAL_SYNC_BRANCH_REF = 'refs/heads/master';
/** A notification older (or further in the future) than this is refused: replay window. */
export const MANUAL_SYNC_REPLAY_WINDOW_MS = 5 * 60 * 1000;
export const MANUAL_SYNC_SIGNATURE_HEADER = 'x-ally-signature';
/** A failing event is retried this many times in all, then shown as failed. */
export const MANUAL_SYNC_MAX_ATTEMPTS = 5;
/** An event claimed for longer than this is taken back (the worker died). */
export const MANUAL_SYNC_STUCK_MINUTES = 15;
/** GitHub's compare API returns at most this many commits; the rest is picked up on the next pass. */
export const MANUAL_SYNC_COMPARE_MAX_COMMITS = 250;
export const MANUAL_SYNC_RECONCILE_TASK = 'product-manual-sync-reconcile';
/** While the sync is on, chat and the weekly agent stop at this share less of the month, keeping it for the sync. */
export const MANUAL_SYNC_RESERVE_SHARE = 0.3;
/** No repeat of the "sync is behind" message inside this window. */
export const MANUAL_SYNC_ALERT_REPEAT_HOURS = 12;
export const MANUAL_SYNC_ALERT_TASK = 'product-manual-sync-alert';
/** An unprocessed event older than this is a freshness alert (S4 wires the alert). */
export const MANUAL_SYNC_ALERT_AFTER_HOURS = 24;
