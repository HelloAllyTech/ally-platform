/**
 * Ideas and capture (chunk 04; ideas only since plan.md HP10). Every value is defined once here;
 * the migrations' CHECKs repeat the enums.
 */

/**
 * An idea's state (HP10): Not started (captured, quiet, asks nothing), In interview, Opportunity,
 * Closed (declined or archived, kept for reference). Captures start Not started.
 */
export const IDEA_STATES = [
  'not_started',
  'in_interview',
  'opportunity',
  'closed',
] as const;
export type IdeaState = (typeof IDEA_STATES)[number];

/**
 * Before HP10 a capture was an idea or a note, and an idea was `new` or `ready_for_interview`.
 * Both columns stay on the table, no longer written after insert, until a later cleanup drops them
 * (CHUNK-05-NOTES "Ideas only"). Reads use `state`.
 */
export const CAPTURE_KINDS = ['idea', 'note'] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];
export const IDEA_STATUSES = ['new', 'ready_for_interview'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const CAPTURE_SOURCES = ['typed', 'spoken'] as const;
export type CaptureSource = (typeof CAPTURE_SOURCES)[number];

export const CAPTURE_LINK_KINDS = ['evidence'] as const;
export type CaptureLinkKind = (typeof CAPTURE_LINK_KINDS)[number];

export const CAPTURE_LIMITS = {
  /** The person's own words. Two minutes of speech is well under this. */
  WORDS_MAX: 4000,
  TITLE_MAX: 120,
  /** A title cut from the words when nothing was understood. */
  FALLBACK_TITLE_WORDS: 12,
  AREA_MAX: 80,
  /** Understanding calls per person per IST day; past it, captures save without one. */
  DAILY_UNDERSTAND_CAP: 60,
  /** What reaches the model: the words, capped. */
  UNDERSTAND_INPUT_CHARS: 4000,
  UNDERSTAND_MAX_TOKENS: 300,
  UNDERSTAND_TIMEOUT_MS: 20_000,
  /** Similar ideas: how many earlier rows are scanned, and how many come back. */
  SIMILAR_SCAN: 400,
  SIMILAR_MAX: 3,
  /** Dice overlap of content words, and at least this many shared words. */
  SIMILAR_MIN_SCORE: 0.25,
  SIMILAR_MIN_SHARED: 2,
  /** My ideas page size. */
  LIST_MAX: 100,
  /** Areas offered as suggestions. */
  AREAS_MAX: 50,
} as const;

/** AI task registry rows (`taskId`) and their `llm_usage` labels (LlmTask). */
export const PRODUCT_HUB_UNDERSTAND_TASK_ID = 'product-hub-understand-capture';

/** Why nothing was understood, so the screen can say so plainly. */
export const UNDERSTAND_SKIPS = ['daily_cap', 'failed'] as const;
export type UnderstandSkip = (typeof UNDERSTAND_SKIPS)[number];
