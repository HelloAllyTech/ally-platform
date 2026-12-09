/**
 * The one-way copy of the old Roadmap into the Hub (chunk 10a). Every value a CHECK constraint in
 * migration 1994720000000-CreateProductHubOldRoadmapImport also names lives here once.
 */

export const IMPORT_TRIGGERS = ['manual', 'scheduled'] as const;
export type ImportTrigger = (typeof IMPORT_TRIGGERS)[number];

export const IMPORT_STATUSES = [
  'running',
  'done',
  /** Stopped by hand. What it copied is kept; the rest is copied by the next refresh. */
  'stopped',
  /** The next grading call could have passed the cap. The rest waits for the next refresh. */
  'stopped_at_cap',
  /** The process ended mid-run (a deploy). The next refresh carries on from where it stopped. */
  'interrupted',
  'failed',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** The counts a refresh keeps, in the order the Settings screen shows them. */
export const IMPORT_COUNTS = [
  'added',
  'updated',
  'closed',
  'regraded',
  /** Grades taken over from the dry run instead of a new call (the item hadn't changed since). */
  'reused',
  'unchanged',
  /** Started, closed or answered in the Hub: the Hub owns it now, so only its text may follow. */
  'kept',
  /** Left out in the dry run's review. */
  'leftOut',
  /** Not reached: the refresh stopped first (by hand, at the cap, or a restart). */
  'notReached',
  'failed',
] as const;
export type ImportCount = (typeof IMPORT_COUNTS)[number];

/** Who recorded the evidence the copy pre-fills (`recordedByCheck`, a code check). */
export const IMPORT_CHECK = 'old_roadmap_import';

/** Why a refresh withdraws evidence it pre-filled earlier (only on open pieces it still owns). */
export const IMPORT_WITHDRAW_REASON =
  'Refreshed from the old Roadmap: its text changed and it was graded again.';

export const IMPORT_LIMITS = {
  /** In code, like the dry run's: a refresh stops before a grading call that could pass it. */
  RUN_CAP_USD: 10,
  /** Items copied at once. Small: it must not crowd shared traffic. */
  CONCURRENCY: 3,
  /** A refresh still `running` with no write for this long was cut off by a restart. */
  STALE_RUN_MINUTES: 15,
  /** Refreshes listed on the Settings screen. */
  HISTORY: 10,
} as const;

/** The daily refresh, on the shared scheduler's daily tick (00:05 UTC), one replica per tick. */
export const IMPORT_TICK = {
  interval: 'daily',
  task: 'product_hub_old_roadmap_refresh',
  /** Off unless set to `true`; and even then only once a first import exists and someone holds PRODUCT_HUB. */
  env: 'PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH',
} as const;
