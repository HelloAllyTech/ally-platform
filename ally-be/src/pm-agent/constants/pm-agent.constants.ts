import { PmCardStatus } from '../enum/pm-agent.enum';

/** The 10-second undo window after Accept (plan §2.3); the card is filed when it closes. */
export const PM_UNDO_WINDOW_MS = 10_000;

/** A reason may be added or replaced this long after a reject (the reason toast). */
export const PM_REJECT_REASON_WINDOW_MS = 30_000;

/** A skipped question is not asked again for this long. */
export const PM_SKIP_SUPPRESSION_MS = 14 * 24 * 60 * 60 * 1000;

/** How long a parked outbox row (a transient filing failure) waits before the next try. */
export const PM_OUTBOX_RETRY_MS = 5 * 60 * 1000;

/** A claimed outbox row is locked this long; a crashed worker's row is retaken after. */
export const PM_OUTBOX_LOCK_MS = 2 * 60 * 1000;

/** Attempts at one step before the card goes to needs_attention. */
export const PM_OUTBOX_MAX_ATTEMPTS = 5;

/** Settings validation bounds (docs/pm-agent.md). */
export const PM_SETTINGS_LIMITS = {
  QUEUE_CAP_MIN: 1,
  QUEUE_CAP_MAX: 10,
  RUN_HOUR_MIN: 0,
  RUN_HOUR_MAX: 23,
  LESSONS_WEEKDAY_MIN: 0,
  LESSONS_WEEKDAY_MAX: 6,
  MANDATE_MAX: 4000,
  MEMORY_VALUE_MAX: 2000,
  FEEDBACK_TEXT_MAX: 2000,
  REASON_MAX: 500,
  CUSTOM_ANSWER_MAX: 500,
} as const;

/** IST is UTC+05:30 with no DST: the month and run-hour boundaries use it. */
export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Builder's userId for platform actions nobody clicked (auto-merge uses the same). */
export const PM_PLATFORM_USER_ID = 0;

/**
 * Cards waiting for a person in the agent's own feed. Since recommendations are filed to the
 * Roadmap on creation (2026-12-02), in practice these are open questions. Not the cap: see
 * PM_OCCUPANCY_CARD_STATUSES.
 */
export const PM_QUEUE_STATUSES: PmCardStatus[] = [PmCardStatus.OPEN];

/**
 * Card statuses that hold a slot under the queue cap: open (questions), and recommendations
 * on their way to the Roadmap. Together with the agent's ideas still awaiting an Owner's review
 * on the Roadmap (`PmAgentCardRepository.countQueueOccupancy`), this is what the cap limits, so
 * auto-filing keeps the board from filling with unreviewed agent ideas.
 */
export const PM_OCCUPANCY_CARD_STATUSES: PmCardStatus[] = [
  PmCardStatus.OPEN,
  PmCardStatus.ACCEPTED_PENDING,
  PmCardStatus.QUEUED,
];

/** Accepted work still moving: waiting out the undo window, being filed, or on the roadmap. */
export const PM_IN_PROGRESS_STATUSES: PmCardStatus[] = [
  PmCardStatus.ACCEPTED_PENDING,
  PmCardStatus.QUEUED,
  PmCardStatus.FILED,
];

/**
 * Accepted work that stopped in front of a person (unless dismissed). FAILED and
 * MERGED_NOT_RELEASED are legacy Builder statuses; migration 1982100000100 moved every such
 * card to handed_off, so in practice this is NEEDS_ATTENTION.
 */
export const PM_NEEDS_YOU_STATUSES: PmCardStatus[] = [
  PmCardStatus.FAILED,
  PmCardStatus.NEEDS_ATTENTION,
  PmCardStatus.MERGED_NOT_RELEASED,
];

/**
 * Statuses the reconcile job re-reads from the roadmap: a filed card follows its opportunity.
 * A card archived by a decline is re-read too, so an Owner's Reopen or Undo of that decline
 * (US-15) brings the card back to filed instead of leaving it not pursued.
 */
export const PM_RECONCILED_STATUSES: PmCardStatus[] = [
  PmCardStatus.FILED,
  PmCardStatus.ROADMAP_ARCHIVED,
];

/** Filed cards read per page by the reconcile tick (US-53: it pages through all of them). */
export const PM_RECONCILE_PAGE = 200;

/** Open cards expire after this many days of evidence age (US-48). */
export const PM_CARD_EXPIRY_DAYS = 14;

/** Run now: at most this many manual runs per IST day, and this gap between two (US-47). */
export const PM_MANUAL_RUN_DAILY_CAP = 3;
export const PM_MANUAL_RUN_COOLDOWN_MS = 30 * 60 * 1000;

/** The Agent › History view. */
export const PM_HISTORY_STATUSES: PmCardStatus[] = [
  PmCardStatus.REJECTED,
  PmCardStatus.FEEDBACK_CLOSED,
  PmCardStatus.ANSWERED,
  PmCardStatus.SKIPPED,
  PmCardStatus.EXPIRED,
  PmCardStatus.WITHDRAWN,
];

/** Scheduler task names (scheduledTaskRegistry). */
export const PM_AGENT_RECONCILE_TASK = 'pm-agent-reconcile';
export const PM_AGENT_RECONCILE_INTERVAL = '5min';

/**
 * Advisory-lock namespace for the outbox worker. Not 4919 (scheduler), 4920 (UX Signals /
 * Debrief schedules) or 4921 (global scenario tenant): a shared namespace would make
 * unrelated jobs skip or block each other.
 */
export const PM_OUTBOX_LOCK_NAMESPACE = 1982000;
export const PM_OUTBOX_LOCK_KEY = 1;

/** `pm_agent_signals.source` for the weekly dead-code report (scripts/dead_code.py --publish). */
export const DEAD_CODE_SIGNAL_SOURCE = 'dead_code';

/**
 * A dead-code signal older than this has not been re-published, so the module was cleaned up
 * (or the report stopped running). The lane tool leaves it out rather than cite stale counts.
 * The report publishes weekly; this gives it one missed run of slack.
 */
export const DEAD_CODE_SIGNAL_FRESH_DAYS = 10;

/** Bounds for one published module: the report is bounded text, never a code dump. */
export const DEAD_CODE_LIMITS = {
  GROUPS_MAX: 400,
  KEY_MAX: 160,
  TITLE_MAX: 200,
  ITEMS_MAX: 40,
  ITEM_MAX: 200,
  /**
   * One module's snapshot as the agent reads it (JSON characters). Items are dropped whole to
   * fit; the snapshot says how many were listed against the module total.
   */
  SNAPSHOT_MAX_CHARS: 3000,
} as const;
