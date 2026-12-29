/** 12-29 (owner): the shelf holds three PRDs, refilled one at a time. */
export const SHELF = {
  PLACES: 3,
  /** Researched problems kept unwritten: with fewer, the agent looks for more (once a day). */
  BACKLOG_MIN: 8,
  /**
   * PRDs written in a day at most, whatever becomes of them: when every one fails its checks, the
   * agent stops until tomorrow instead of spending the month on it.
   */
  WRITES_PER_DAY: 12,
  /** After a decision, so the order it teaches is worked out first. */
  NEXT_SOON_MS: 20_000,
  COMMENT_MIN: 3,
  COMMENT_MAX: 2000,
  /** How long one that was sent back and then failed its checks is shown with why. */
  FELL_OUT_DAYS: 14,
  TALK_MAX: 60,
  /** Questions about PRDs in a day, everyone's together: each one is a model call. */
  ASKS_PER_DAY: 40,
  /** An answer still being worked out after this was cut (a deploy, a crash). */
  TALK_STALE_MS: 5 * 60_000,
} as const;

/** `product_hub_owner_decisions.reason` of a row that left the shelf without being decided. */
export const LEFT_SHELF = {
  /** The product owner sent it back with a comment. */
  SENT_BACK: 'sent_back',
  /** It waited from before the shelf: it is written again as a one-page PRD, through the checks. */
  RECHECK: 'recheck',
} as const;
