/**
 * Old Roadmap dry run (docs/product-hub/chunks/chunk-03.md). Every value a CHECK constraint in
 * migration 1994530000000-CreateProductHubAssessment also names lives here once.
 */

/**
 * Where an old Roadmap item would land in the Hub. Ideas only (plan.md HP10): archived or declined
 * work becomes a Closed idea, thin and stale work a Not started idea.
 */
export const OLD_ROADMAP_LANDINGS = [
  'closed',
  'not_started',
  'opportunity',
  'idea',
] as const;
export type OldRoadmapLanding = (typeof OLD_ROADMAP_LANDINGS)[number];

/**
 * Before HP10, `closed` and `not_started` were one landing, `note`. Runs stored then keep it;
 * reads name it by the item's landing reason (`publicLanding`), and nothing writes it any more.
 */
export const LEGACY_NOTE_LANDING = 'note';

/** Landing reasons that make a Closed idea; the other legacy `note` reason is thin and stale. */
export const CLOSED_LANDING_REASONS: readonly string[] = [
  'archived',
  'declined',
];

/**
 * Why the landing rules picked a landing, in rule order. The first match wins (brief §2):
 * archived or declined → Closed idea; built or released → Opportunity; thin and stale → Not
 * started idea; the rest → idea.
 */
export const OLD_ROADMAP_LANDING_REASONS = [
  'archived',
  'declined',
  'released',
  'building_or_later',
  'thin_and_stale',
  'everything_else',
] as const;
export type OldRoadmapLandingReason =
  (typeof OLD_ROADMAP_LANDING_REASONS)[number];

/** `planStage` values that mean the work is being built or is done (brief §2). */
export const BUILDING_OR_LATER_PLAN_STAGES: readonly string[] = [
  'building',
  'launching',
  'measuring',
  'learned',
  'closed',
];

export const ASSESSMENT_RUN_STATUSES = [
  'running',
  'done',
  /** Stopped because the next call would have passed the cap. Graded items are kept. */
  'stopped_at_cap',
  /** Stopped by hand. Graded items are kept. */
  'stopped',
  /** The process ended mid-run (a restart). Graded items are kept. */
  'interrupted',
  'failed',
] as const;
export type AssessmentRunStatus = (typeof ASSESSMENT_RUN_STATUSES)[number];

/** A graded criterion's verdict, after code applied its evidence rule. */
export const ASSESSMENT_VERDICTS = ['met', 'partly_met', 'missing'] as const;
export type AssessmentVerdict = (typeof ASSESSMENT_VERDICTS)[number];

/** Why an item was not sent to the model. */
export const ASSESSMENT_SKIP_REASONS = [
  /** Closed and Not started ideas are not graded (brief §6; plan.md HP10). */
  'closed',
  'not_started',
  /** Before HP10: one of the two above. Read through `publicSkipReason`; never written now. */
  'note',
  /**
   * Built or released: the landing rule makes it an Opportunity and nothing it raises changes
   * that, so grading it buys nothing (owner, 12-07).
   */
  'built',
  /**
   * Filed by an app user (`source = consumer`) or by the Debrief agent from roleplays: its text
   * is end-person or learner data, which never reaches a model (CONTEXT.md rule 2).
   */
  'end_person_text',
  /** The run stopped before reaching it. */
  'not_reached',
  /** The model call failed or its answer did not parse. */
  'grading_failed',
] as const;
export type AssessmentSkipReason = (typeof ASSESSMENT_SKIP_REASONS)[number];

/** Landing reasons for work that is built or released: landed by rule, never graded. */
export const BUILT_LANDING_REASONS: readonly OldRoadmapLandingReason[] = [
  'released',
  'building_or_later',
];

/** Roadmap `source` values whose description is written by, or from, an end person. */
export const END_PERSON_SOURCES: readonly string[] = ['consumer', 'debrief'];

export const OLD_ROADMAP_LIMITS = {
  /**
   * The cap, in code (brief §6): a run refuses to start when its estimate is over it and stops
   * before the call that would pass it. Not a Setting on purpose.
   */
  RUN_CAP_USD: 10,
  /** Untouched for this many days, with only a description, lands as a Not started idea. */
  STALE_DAYS: 90,
  /** Items graded at once. Small: the run is a one-off and must not crowd shared traffic. */
  CONCURRENCY: 3,
  /** Output tokens per grading call. */
  MAX_OUTPUT_TOKENS: 3000,
  /** Characters of one source sent to the model. */
  SOURCE_CHARS_MAX: 4000,
  /** Characters of all sources of one item sent to the model. */
  ITEM_CHARS_MAX: 24000,
  /** A quote must have at least this many characters to count. */
  QUOTE_MIN_CHARS: 8,
  QUOTE_MAX_CHARS: 400,
  /** A run still `running` with no write for this long is treated as interrupted. */
  STALE_RUN_MINUTES: 15,
  PAGE_SIZE: 100,
} as const;

export const PRODUCT_HUB_ASSESS_TASK_ID = 'product-hub-assess-item';
