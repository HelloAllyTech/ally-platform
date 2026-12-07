/**
 * Ideas, notes and capture (chunk 04). Every value is defined once here; the migration's CHECKs
 * repeat the enums.
 */

export const CAPTURE_KINDS = ['idea', 'note'] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];

/** An idea's progress. Notes carry `null`. Chunk 05 adds the interview's own states. */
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
  /** Similar notes: how many earlier rows are scanned, and how many come back. */
  SIMILAR_SCAN: 400,
  SIMILAR_MAX: 3,
  /** Dice overlap of content words, and at least this many shared words. */
  SIMILAR_MIN_SCORE: 0.25,
  SIMILAR_MIN_SHARED: 2,
  /** My ideas / My notes page size. */
  LIST_MAX: 100,
  /** Areas offered as suggestions. */
  AREAS_MAX: 50,
} as const;

/** AI task registry rows (`taskId`) and their `llm_usage` labels (LlmTask). */
export const PRODUCT_HUB_UNDERSTAND_TASK_ID = 'product-hub-understand-capture';
export const PRODUCT_HUB_DICTATION_TASK_ID = 'product-hub-dictation';

/** Why nothing was understood, so the screen can say so plainly. */
export const UNDERSTAND_SKIPS = ['daily_cap', 'failed'] as const;
export type UnderstandSkip = (typeof UNDERSTAND_SKIPS)[number];
