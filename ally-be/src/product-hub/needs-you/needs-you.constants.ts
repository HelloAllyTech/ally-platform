/**
 * Passing questions and Needs you (chunk 07). Every value is defined once here; the migration
 * 1994670000000-AddProductHubPassing repeats the enums in its CHECKs.
 */

/** How a card moved: passed by its owner, passed on along a chain, sent back, or settled. */
export const MOVE_KINDS = [
  'pass',
  'pass_on',
  'send_back',
  'answered',
  'not_sure',
  'skipped',
  'withdrawn',
  /**
   * Chunk 10m: the idea's owner took a check asked enough back to answer it themselves ("Answer
   * it myself"). Recorded on its last card; `note` holds the check's key. Asks before it don't
   * count, so the interview asks it again. Migration 1995020000000 adds it to the CHECK.
   */
  'take_back',
] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

export const HUB_NOTIFICATION_KINDS = [
  'passed_to_you',
  'sent_back',
  'answered',
  'reminder',
  'withdrawn',
  // Chunk 08: your idea is an Opportunity; you lead one; you choose one's leader.
  'opportunity',
  'leading',
  'choose_leader',
  // Chunk 10d: someone @mentioned you in a comment on a Hub-born Opportunity.
  'mentioned',
  // 12-15: it was sent to Builder; your idea's Opportunity was marked Not pursuing, and why.
  'building',
  'set_aside',
  // 12-25: a plan you saved from Claude Code could not be copied in, and why.
  'plan_left_out',
  // 12-30: your change to an approved PRD's users, goal, metric or size was decided.
  'bet_change',
] as const;
export type HubNotificationKind = (typeof HUB_NOTIFICATION_KINDS)[number];

/** Chunk 08: the updates the daily email carries (each once), besides the questions waiting. */
export const EMAILED_UPDATE_KINDS: readonly HubNotificationKind[] = [
  'opportunity',
  'leading',
  'choose_leader',
];

export const PASS_LIMITS = {
  /** Passes one card may take (the owner's pass plus passes on). A longer chain stops. */
  CHAIN_MAX: 4,
  NOTE_MAX: 500,
  REASON_MAX: 500,
  /** Updates shown in Needs you. */
  UPDATES_MAX: 20,
  /** Hub notification text. */
  TEXT_MAX: 300,
  /** Seconds the design tells a person a card takes. */
  SECONDS_PER_CARD: 30,
  /**
   * Revamp R8: days a Hub-born Opportunity may sit in To build before Needs you asks its leader
   * (its owner while it has none) "Still the plan?". Two weeks: a sprint's worth of waiting.
   */
  STUCK_DAYS: 14,
} as const;

/** The scheduled tick that sends reminders and the daily email (the shared scheduler's 15 min). */
export const NEEDS_YOU_TICK = {
  interval: '15min',
  task: 'product_hub_needs_you',
} as const;

/**
 * The daily email goes once per person per IST day, from this hour on (IST). Reminders count
 * working days (Mon–Fri, IST) from Settings' `reminderWorkingDays`.
 *
 * For local testing only: `PRODUCT_HUB_REMINDER_AFTER_MINUTES` replaces the working days with
 * minutes, and `PRODUCT_HUB_DAILY_EMAIL_HOUR_IST` moves the email's hour.
 */
export const DAILY_EMAIL_HOUR_IST = 9;
