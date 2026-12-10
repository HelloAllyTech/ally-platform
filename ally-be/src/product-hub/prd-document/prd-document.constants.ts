/**
 * Chunk 10p: the PRD as a written document. A writer pass (Gemini only) composes the document's
 * sections from the met evidence of each piece that locks; code checks every number and stores
 * one version per pass (`product_hub_prd_versions`).
 */

/** The registry row (`ai-task-registry.constants.ts`) and usage label of the writer pass. */
export const PRD_WRITER_TASK_ID = 'product-hub-prd-writer';

/**
 * The writer runs on Gemini only (owner, 12-10): no Anthropic and no OpenAI fallback. A model the
 * Skills Store names for the prompt is used only when it is a Gemini model; otherwise this one.
 */
export const PRD_WRITER_PROVIDER = 'gemini';
export const PRD_WRITER_MODEL = 'gemini-2.5-flash';

export const PRD_WRITER_LIMITS = {
  /** What one pass may spend, both calls together (the first and the one retry). */
  CAP_USD: 0.05,
  /** The first call, plus one retry when code finds a number, an id or a fragment it can't keep. */
  MAX_CALLS: 2,
  MAX_OUTPUT_TOKENS: 6000,
  /** All facts together; the oldest are cut first beyond it. */
  MAX_INPUT_CHARS: 24_000,
  /** One fact's text. */
  MAX_FACT_CHARS: 1200,
  TIMEOUT_MS: 90_000,
  /** Passes one idea may start in 24 hours (locks, relocks, first opens and Retry together). */
  MAX_PASSES_PER_DAY: 12,
  /** A pass still "writing" after this was cut short (a deploy restarts ally-be often). */
  STALE_WRITING_MS: 4 * 60_000,
  /** Characters a written body may have, after which it is cut at a sentence. */
  MAX_TEXT_CHARS: 1500,
  MAX_LIST_ITEMS: 12,
  MAX_BARS: 8,
} as const;

/** The document's sections, in reading order. */
export const PRD_DOC_SECTIONS = [
  'summary',
  'problem',
  'goal',
  'scope',
  'userStory',
  'acceptance',
  'success',
  'evidence',
  'openQuestions',
] as const;
export type PrdDocSectionKey = (typeof PRD_DOC_SECTIONS)[number];

/** The headings people read (the board "Opportunity PRD · document view"). */
export const PRD_DOC_HEADINGS: Record<PrdDocSectionKey, string> = {
  summary: 'Summary',
  problem: 'Problem',
  goal: 'Goal and strategy fit',
  scope: 'Scope',
  userStory: 'User story',
  acceptance: 'Acceptance criteria',
  success: "How we'll know it worked",
  evidence: 'Evidence',
  openQuestions: 'Open questions',
};

/**
 * The sections each interviewing agent's piece writes. Summary is recomposed on every pass;
 * Evidence and Open questions take findings from any piece.
 */
export const PRD_SECTIONS_BY_AGENT: Readonly<
  Record<string, readonly PrdDocSectionKey[]>
> = {
  idea: [
    'summary',
    'problem',
    'goal',
    'scope',
    'success',
    'evidence',
    'openQuestions',
  ],
  strategy: ['summary', 'goal', 'evidence', 'openQuestions'],
  prd: [
    'summary',
    'problem',
    'scope',
    'userStory',
    'acceptance',
    'success',
    'evidence',
    'openQuestions',
  ],
};

/**
 * Where a check's met evidence belongs, by the seeded criterion keys. A key Settings added later
 * goes to the writer with its label only, and it places it.
 */
export const PRD_SECTION_OF_CHECK: Readonly<Record<string, PrdDocSectionKey>> =
  {
    who_it_affects: 'problem',
    pain_or_gain: 'problem',
    clear_why: 'problem',
    outcome: 'problem',
    goal_before_solution: 'goal',
    strategic_fit: 'goal',
    names_bet: 'goal',
    wont_do_check: 'goal',
    scope_boundary: 'scope',
    non_goals: 'scope',
    user_story: 'userStory',
    acceptance_criteria: 'acceptance',
    success_signal: 'success',
    success_measure: 'success',
    independent_evidence: 'evidence',
  };

export const PRD_VERSION_STATUSES = ['writing', 'written', 'failed'] as const;
export type PrdVersionStatus = (typeof PRD_VERSION_STATUSES)[number];

/** What started a pass. */
export const PRD_TRIGGERS = [
  'locked',
  'relocked',
  'first_open',
  'retry',
  // A person corrected an answer on a locked piece: the writer reads it again.
  'corrected',
  // A person edited a section, or chose between their edit and the Hub's new text.
  'edited',
  'reviewed',
] as const;
export type PrdTrigger = (typeof PRD_TRIGGERS)[number];

/** Why a pass didn't write, in plain words for the page. */
export const PRD_WRITE_FAILED = "Couldn't write the PRD.";

/** A section a person edits: Markdown, at most this long. */
export const PRD_EDIT_LIMITS = {
  MAX_MARKDOWN: 8000,
  MAX_SUMMARY: 200,
} as const;
