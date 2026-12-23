/**
 * Chunk 10p: the PRD as a written document. A writer pass (Gemini only) composes the document's
 * sections from the met evidence of each piece that locks; code checks every number and stores
 * one version per pass (`product_hub_prd_versions`).
 */

/** The registry row (`ai-task-registry.constants.ts`) and usage label of the writer pass. */
export const PRD_WRITER_TASK_ID = 'product-hub-prd-writer';

/**
 * The writer's code default. 12-17: Hub Settings › Models (writing and research) replaces it when
 * set, and a model the Skills Store names for the prompt wins over both.
 */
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
  /**
   * Passes one idea may start in 24 hours (locks, relocks, first opens, Retry and, since 12-15
   * HP11, the draft passes each settled answer starts, together).
   */
  MAX_PASSES_PER_DAY: 24,
  /** A pass still "writing" after this was cut short (a deploy restarts ally-be often). */
  STALE_WRITING_MS: 4 * 60_000,
  /** Characters a written body may have, after which it is cut at a sentence. */
  MAX_TEXT_CHARS: 1500,
  MAX_LIST_ITEMS: 12,
  MAX_BARS: 8,
  /** Chunk 10t: requirements a version keeps, and acceptance criteria under each. */
  MAX_REQUIREMENTS: 10,
  MAX_CRITERIA_PER_REQUIREMENT: 8,
  /** A requirement's title: a short label, not a sentence. */
  MAX_TITLE_CHARS: 90,
  /** Lines of "What the Hub searched" under What already exists. */
  MAX_SEARCHED_LINES: 10,
  /** Research findings on what already exists the writer gets, the newest kept. */
  MAX_EXISTING_FINDINGS: 20,
} as const;

/**
 * Every section a PRD version can have. Chunk 10t added Users and context, What already exists,
 * Requirements (each with its own acceptance criteria) and Assumptions: what the old Roadmap's
 * PRD (`BuilderPrdDocument`) held. `acceptance` (one list for the whole idea) is how versions
 * written before 10t, or on the old writer prompt, hold their criteria.
 */
export const PRD_ALL_SECTIONS = [
  'summary',
  'problem',
  'users',
  'existing',
  'goal',
  'scope',
  'userStory',
  'requirements',
  'acceptance',
  'assumptions',
  'success',
  'evidence',
  'openQuestions',
  // 12-15: the build half the old Roadmap PRD held (Configuration, Depends on, the brief's
  // alternatives dropped and reach), drafted by the build planner after the writer.
  'configuration',
  'dependsOn',
  'alternatives',
  'reach',
] as const;
export type PrdDocSectionKey = (typeof PRD_ALL_SECTIONS)[number];

/**
 * The sections of a version written before chunk 10t, or on the old writer prompt, in reading
 * order. Stored versions have no `layout` and render exactly as they did.
 */
export const PRD_DOC_SECTIONS: readonly PrdDocSectionKey[] = [
  'summary',
  'problem',
  'goal',
  'scope',
  'userStory',
  'acceptance',
  'success',
  'evidence',
  'openQuestions',
];

/**
 * Chunk 10t: a version in the new layout (`body.layout === 2`), in reading order. `acceptance`
 * shows there only while the version still holds an idea-wide list (or a person edited it).
 */
export const PRD_DOC_SECTIONS_V2: readonly PrdDocSectionKey[] = [
  'summary',
  'problem',
  'users',
  'reach',
  'existing',
  'goal',
  'scope',
  'userStory',
  'requirements',
  'acceptance',
  'configuration',
  'dependsOn',
  'assumptions',
  'alternatives',
  'success',
  'evidence',
  'openQuestions',
];

/**
 * 12-15 (owner: the Hub PRD must be at least as good as the old Roadmap one): the sections the
 * build planner drafts after the writer. Requirements only when the writer wrote none.
 */
export const PRD_BUILD_SECTIONS: readonly PrdDocSectionKey[] = [
  'requirements',
  'configuration',
  'dependsOn',
  'alternatives',
  'reach',
];

/** The writer sections whose change re-drafts the build half (or a first pass). */
export const PRD_BUILD_INPUT_SECTIONS: readonly PrdDocSectionKey[] = [
  'summary',
  'scope',
  'userStory',
  'existing',
  'requirements',
];

export const PRD_BUILD_PLAN_TASK_ID = 'product-hub-prd-build-plan';

export const PRD_BUILD_PLAN_LIMITS = {
  /** One call, apart from the writer's cap: a pass spends at most both caps together. */
  CAP_USD: 0.05,
  MAX_OUTPUT_TOKENS: 6000,
  /** The PRD so far, as the planner reads it. */
  MAX_PRD_CHARS: 12_000,
  MAX_REQUIREMENTS: 8,
  MAX_CRITERIA_PER_REQUIREMENT: 5,
  MAX_ITEMS: 8,
} as const;

/** Sections only the new writer answer has: any of them in an answer marks it layout 2. */
export const PRD_V2_ONLY_SECTIONS: readonly PrdDocSectionKey[] = [
  'users',
  'existing',
  'requirements',
  'assumptions',
];

/** The headings people read (the board "Opportunity PRD · document view"). */
export const PRD_DOC_HEADINGS: Record<PrdDocSectionKey, string> = {
  summary: 'Summary',
  problem: 'Problem',
  users: 'Users and context',
  existing: 'What already exists',
  goal: 'Goal and strategy fit',
  scope: 'Scope',
  userStory: 'User story',
  requirements: 'Requirements',
  acceptance: 'Acceptance criteria',
  assumptions: 'Assumptions',
  success: "How we'll know it worked",
  evidence: 'Evidence',
  openQuestions: 'Open questions',
  configuration: 'Settings and toggles',
  dependsOn: 'Depends on',
  alternatives: 'Alternatives we dropped',
  reach: 'Reach',
};

/**
 * The sections each interviewing agent's piece writes. Summary is recomposed on every pass;
 * Evidence, Open questions and Assumptions take what any piece settled. The PRD piece still lists
 * `acceptance`, so a pass on the old writer prompt writes its list as before; the new prompt
 * writes `requirements` instead (chunk 10t).
 */
export const PRD_SECTIONS_BY_AGENT: Readonly<
  Record<string, readonly PrdDocSectionKey[]>
> = {
  idea: [
    'summary',
    'problem',
    'users',
    'existing',
    'goal',
    'scope',
    // 12-23: who can do what, whatever the type: the product owner reads it before deciding.
    'userStory',
    'assumptions',
    'success',
    'evidence',
    'openQuestions',
  ],
  strategy: ['summary', 'goal', 'assumptions', 'evidence', 'openQuestions'],
  prd: [
    'summary',
    'problem',
    'users',
    'existing',
    'scope',
    'userStory',
    'requirements',
    'acceptance',
    'assumptions',
    'success',
    'evidence',
    'openQuestions',
  ],
};

/**
 * Where a check's met evidence belongs, by the seeded criterion keys. A key Settings added later
 * goes to the writer with its label only, and it places it. Chunk 10t: who it affects feeds Users
 * and context; the acceptance criteria check feeds Requirements (the old prompt reads both facts
 * by their check's label, so it still writes them under Problem and Acceptance criteria).
 */
export const PRD_SECTION_OF_CHECK: Readonly<Record<string, PrdDocSectionKey>> =
  {
    who_it_affects: 'users',
    pain_or_gain: 'problem',
    clear_why: 'problem',
    // 12-23: what changes for them is the goal, now that no check asks for the goal by itself.
    outcome: 'goal',
    goal_before_solution: 'goal',
    strategic_fit: 'goal',
    names_bet: 'goal',
    wont_do_check: 'goal',
    scope_boundary: 'scope',
    non_goals: 'scope',
    user_story: 'userStory',
    acceptance_criteria: 'requirements',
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
