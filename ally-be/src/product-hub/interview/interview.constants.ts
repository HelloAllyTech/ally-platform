/**
 * The Opportunity case interview (chunk 06). Every value is defined once here; the migration
 * 1994650000000-CreateProductHubInterviews repeats the enums in its CHECKs.
 */

/** As the Strategy port defines them: a deep pass researches first; a fast pass follows an answer. */
export const INTERVIEW_PASSES = ['fast', 'deep'] as const;
export type InterviewPass = (typeof INTERVIEW_PASSES)[number];

export const INTERVIEW_TRIGGERS = [
  'start',
  'answer',
  'not_sure',
  'skip',
  'retry',
  /** Chunk 07: a card was passed to someone, so the owner's interview asks its next card. */
  'pass',
] as const;
export type InterviewTrigger = (typeof INTERVIEW_TRIGGERS)[number];

export const INTERVIEW_RUN_STATUSES = [
  'running',
  'finished',
  'budget_spent',
  'failed',
] as const;
export type InterviewRunStatus = (typeof INTERVIEW_RUN_STATUSES)[number];

/**
 * A card is asked, then answered, Not sure, skipped, or withdrawn (the piece locked meanwhile).
 * Chunk 07: `passed` is a card out with someone other than the owner's interview (its holder is
 * `holderUserId`); it is settled by its holder, or sent back along the chain.
 */
export const QUESTION_STATUSES = [
  'asked',
  'passed',
  'answered',
  'not_sure',
  'skipped',
  'withdrawn',
] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/**
 * Card formats: `open` (the person's own words) plus the Strategy port's format registry
 * (`strategy-formats.ts`). Options on a registry format are quick picks that fill the answer box:
 * the answer stored is always the person's words (rule 6).
 */
export const HUB_OPEN_FORMAT = 'open';

/** The gateway agent: the Idea agent. Its tools are allowlisted below and nowhere else (rule 2). */
export const HUB_GATEWAY_AGENT = 'product_hub_idea';

/** Interviews this chunk runs: the Opportunity case only. Other pieces come in chunks 09 and 11. */
export const INTERVIEW_PIECE_KEY = 'opportunity_case';

export const HUB_READ_TOOLS = [
  'hub_interview_context',
  'code_knowledge',
  'search_code',
  'wiki_search',
] as const;
export const HUB_WRITE_TOOLS = [
  'hub_record_research',
  'hub_submit_grades',
  'hub_propose_reopen',
  'hub_ask_question',
] as const;
export const HUB_TOOLS = [...HUB_READ_TOOLS, ...HUB_WRITE_TOOLS] as const;
/** The source tools the researcher may call (sent to ally-ai with their descriptions). */
export const HUB_RESEARCH_TOOLS = [
  'code_knowledge',
  'search_code',
  'wiki_search',
] as const;

export const INTERVIEW_TASK_IDS = {
  QUESTIONS: 'product-hub-interview-questions',
  RESEARCHER: 'product-hub-interview-researcher',
  CRITIC: 'product-hub-grade-piece',
} as const;

export const INTERVIEW_LIMITS = {
  /** What one run may spend, USD. */
  DEEP_CAP_USD: 0.3,
  FAST_CAP_USD: 0.12,
  /** What one person's interviews may spend in an IST day, USD (spend capped under product_hub_*). */
  DAILY_CAP_USD: 3,
  /** One synchronous call to ally-ai per run. */
  RUN_TIMEOUT_MS: 10 * 60 * 1000,
  /** A run still `running` after this died with its process; it no longer holds the idea. */
  STALE_RUN_MS: 15 * 60 * 1000,
  /** Cards one check may get before it waits for a person to pass it on (chunk 07). */
  ASKS_PER_CHECK: 2,
  /** Share of an "answered" finding's words the cited lookup result must contain. */
  FINDING_GROUNDED: 0.5,
  TEXT_MAX: 500,
  WHY_MAX: 1000,
  RESEARCH_NOTE_MAX: 1000,
  ANSWER_MAX: 4000,
  OPTIONS_MAX: 6,
  OPTION_MAX: 120,
  FINDINGS_PER_CALL: 10,
  FINDING_MAX: 2000,
  /** Questions this similar to an earlier one on the same checks are refused (the ranker's Jaccard). */
  DUPLICATE_SIMILARITY: 0.7,
} as const;
