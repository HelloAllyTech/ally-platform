export const SHELF = {
  /**
   * PRDs that wait at most, unless more are asked for. 12-30 (owner): no longer a number to reach. The
   * agent does not go looking again and again to fill it, and what still has a doubt or an open
   * question waits apart, under "Needs work".
   */
  PLACES: 10,
  /** "Write more" adds this many places, for that day. */
  MORE: 5,
  PLACES_MAX: 50,
  /**
   * 12-31 (owner): one run is one session on one pain or gain, researched in depth for its PRD. This
   * many sessions run side by side; they share GitHub's code searches a minute and the providers' limits.
   */
  SESSIONS: 3,
  /** Opportunities chosen for a goal and not started on: with fewer, it plans again, once a day. */
  BACKLOG_MIN: 4,
  /**
   * PRDs tried in a day at most, whatever becomes of them. A session costs about $1, also one that
   * closes with nothing, so this only stops a loop gone wrong: the month's budget is the real limit (01-01, owner: PRDs
   * never wait for the next day; it was 15).
   */
  WRITES_PER_DAY: 100,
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

/** 12-29 (owner): a person's PRD passes the same checks before they can submit it. */
export const IDEA_PAGE = {
  /** What one check may spend; most cost a few cents. */
  CAP_USD: 0.5,
  /** Checks of one PRD in a day: each is two to four model calls. */
  CHECKS_PER_DAY: 15,
  /** One still working after this was cut (a deploy, a crash). Longer than the call may take. */
  STALE_MINUTES: 7,
  TIMEOUT_MS: 6 * 60_000,
} as const;

/** `product_hub_owner_decisions.reason` of a row that left the shelf without being decided. */
export const LEFT_SHELF = {
  /** The product owner sent it back with a comment. */
  SENT_BACK: 'sent_back',
  /** It waited from before the shelf: it is written again as a one-page PRD, through the checks. */
  RECHECK: 'recheck',
} as const;
