/**
 * Opportunities, the Roadmap feed and documents (chunk 08). Every value is defined once here; the
 * migration 1994690000000-CreateProductHubOpportunities repeats the enums in its CHECKs.
 */

/** `active` once every needed piece is locked; `revisiting` while a reopened piece is open again. */
export const OPPORTUNITY_STATUSES = ['active', 'revisiting'] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export const OPPORTUNITY_EVENT_KINDS = [
  'generated',
  'moved_back',
  'returned',
  'leader_chosen',
  'leader_changed',
  // Chunk 10d: a Hub-born Opportunity's lifecycle and details.
  'stage_set',
  'released',
  'not_pursuing',
  'reopened',
  'archived',
  'unarchived',
  'details_edited',
  'leader_removed',
  'handed_over',
  // 12-15: an accepted Opportunity sent to Builder.
  'sent_to_builder',
] as const;
export type OpportunityEventKind = (typeof OPPORTUNITY_EVENT_KINDS)[number];

/** What the feed shows in its Status column (code decides, from the row). */
export const FEED_STATUSES = [
  'needs_leader',
  'led',
  'revisiting',
  // Chunk 10d: Released, Not pursuing or Archived with nobody leading it; it asks for no leader.
  'settled',
] as const;
export type FeedStatus = (typeof FEED_STATUSES)[number];

/** The piece whose evidence makes the case paragraph and the "Shaped by" line. */
export const CASE_PIECE_KEY = 'opportunity_case';

/**
 * The code comes from the old Roadmap's sequence (HP1), in its format: `OPP-` and four digits.
 * `nextval` only: no old Roadmap table is read or written.
 */
export const OPPORTUNITY_CODE_SQL = `SELECT 'OPP-' || lpad(nextval('roadmap_opportunity_code_seq')::text, 4, '0') AS "code"`;

export const OPPORTUNITY_LIMITS = {
  /**
   * Opportunities the feed returns. The Roadmap counts, filters and searches them in the browser,
   * so this must cover the whole Roadmap: the old Roadmap copy alone brought 482 (chunk 10a).
   */
  FEED_MAX: 2000,
  /** Chunk 10d: comments shown on a Hub-born Opportunity, a comment's length, its @mentions. */
  COMMENTS_MAX: 500,
  COMMENT_MAX: 4000,
  MENTIONS_MAX: 20,
  /** The Not pursuing reason: the old Roadmap's decline reason cap (REVIEW_REASON_MAX). */
  REASON_MAX: 300,
  /** A Hub-born title: the Hub idea's title column (an imported one uses the old Roadmap's cap). */
  TITLE_MAX: 120,
  /** Characters of the case paragraph before it is cut at a sentence. */
  CASE_MAX: 900,
  /** Latest decisions shown in the preview, and on the page. */
  DECISIONS_PREVIEW: 2,
  DECISIONS_PAGE: 20,
  /** Hub update text (the notifications table's column). */
  TEXT_MAX: 300,
} as const;

/** 12-15: a New Opportunity's limits (the capture limits for an idea's title and words). */
export const MANUAL_LIMITS = { TITLE_MAX: 120, WORDS_MAX: 4000 } as const;
