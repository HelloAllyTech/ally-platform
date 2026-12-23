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
  /**
   * 12-23: its question is on screen and the run only looks things up. It no longer holds the
   * idea, so an answer starts its own pass at once.
   */
  'researching',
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

/**
 * The evidence-plan card (owner, 12-09): when research finds no source for a `two_sources` check
 * (the PRD's "Backed by evidence, or a plan to gather it"), the interview asks once for the
 * experiment that will produce the evidence instead of asking again and again for sources. Its
 * answer is recorded as an evidence plan (`evidence_plan:<card id>`) and can settle the check.
 * Shown as an open card.
 */
export const HUB_EVIDENCE_PLAN_FORMAT = 'evidence_plan';
export const EVIDENCE_PLAN_QUESTION =
  "There's no evidence for this yet. What experiment would show it?";
export const EVIDENCE_PLAN_WHY =
  "Research found no sources for this check. Say what you'll try, with whom, the result you expect, and the result that would change your mind.";

/** The gateway agent: the Idea agent. Its tools are allowlisted below and nowhere else (rule 2). */
export const HUB_GATEWAY_AGENT = 'product_hub_idea';

/** The Opportunity case, the first piece interviewed (chunk 06). */
export const INTERVIEW_PIECE_KEY = 'opportunity_case';

/**
 * Chunk 10o: the researcher's checkable sources beyond the code (`research-sources.service.ts`):
 * analytics aggregates, the Product Manual, user interviews, bug reports, the old Roadmap and UX
 * signals. Read-only; no LLM call behind any of them. Chunk 10r: the Context Library's general
 * guidance (`context_library_search`; a query embedding in ally-ai, no completion call).
 */
export const HUB_SOURCE_TOOLS = [
  'analytics_usage',
  'analytics_language_quality',
  'analytics_ai_spend',
  'manual_search',
  'manual_read',
  'user_interviews',
  'bug_reports',
  'roadmap_search',
  'ux_friction',
  'context_library_search',
] as const;
export type HubSourceTool = (typeof HUB_SOURCE_TOOLS)[number];

/** Chunk 10o: ally-ai's code records the pages a web search returned (never the model). */
export const HUB_WEB_RESULTS_TOOL = 'hub_record_web_results';
/** 12-23: which outside facts are worth a web search; code decides (`web-need.rules`). */
export const HUB_WEB_PLAN_TOOL = 'hub_plan_web_search';
/** 12-23: the question is asked; the run carries on looking things up behind it. */
export const HUB_KEEP_LOOKING_TOOL = 'hub_keep_looking';

/**
 * Chunk 10q, answer first: the strategy in one read (bets, won't-do, who we serve, goals, goal
 * impact) and the names-only catalog of roles and org types. Every agent reads them.
 */
export const HUB_STRATEGY_OVERVIEW_TOOL = 'hub_strategy_overview';
export const HUB_CATALOG_TOOL = 'hub_ally_catalog';
/**
 * Chunk 10q: the Skills Store's edits by product area and by role, counts only (no people). For
 * ideas about prompts: who edits them, how often, and how many each area has.
 */
export const HUB_PROMPT_EDITS_TOOL = 'hub_skills_store_edits';

/**
 * 12-15 (owner: "is actual research happening?"): merged pull requests in the area, so research
 * sees what changed recently. GitHub's issues search; titles and dates only, no people.
 */
export const HUB_RECENT_CHANGES_TOOL = 'recent_changes';

/**
 * 12-15: what every deep pass looks up in code before the researcher starts, whatever it would
 * have chosen (prod, 12-05..12-15: analytics in 12 of 28 deep runs, bugs in 10, the old Roadmap in
 * 9). Each read goes through its tool, so it shows as a research step and its sources are citable.
 */
export const HUB_SWEEP = {
  /** Words from the idea's title (then its words) that make the sweep's keyword query. */
  QUERY_WORDS: 5,
  /** Hits the context hands the researcher, newest-looked-up last; each cut to TEXT_CHARS. */
  HITS: 40,
  TEXT_CHARS: 300,
  /** Merged pull requests looked at: this many days back. */
  RECENT_CHANGE_DAYS: 120,
  /** Runs remembered as swept in this process (a bound, not a rule). */
  REMEMBER_RUNS: 200,
} as const;

/** 12-15: research steps a deep pass's researcher may take (was 8). */
export const RESEARCHER_MAX_STEPS = 14;

export const HUB_READ_TOOLS = [
  'hub_interview_context',
  'code_knowledge',
  'search_code',
  'wiki_search',
  HUB_RECENT_CHANGES_TOOL,
  ...HUB_SOURCE_TOOLS,
  HUB_STRATEGY_OVERVIEW_TOOL,
  HUB_CATALOG_TOOL,
  HUB_PROMPT_EDITS_TOOL,
] as const;
export const HUB_WRITE_TOOLS = [
  HUB_WEB_PLAN_TOOL,
  HUB_KEEP_LOOKING_TOOL,
  HUB_WEB_RESULTS_TOOL,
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
  HUB_RECENT_CHANGES_TOOL,
  ...HUB_SOURCE_TOOLS,
  HUB_STRATEGY_OVERVIEW_TOOL,
  HUB_CATALOG_TOOL,
  HUB_PROMPT_EDITS_TOOL,
] as const;

export const INTERVIEW_TASK_IDS = {
  QUESTIONS: 'product-hub-interview-questions',
  RESEARCHER: 'product-hub-interview-researcher',
  /** Chunk 10o: the deep pass's web search loop (Gemini grounded on Google Search). */
  WEB_RESEARCHER: 'product-hub-interview-web-researcher',
  CRITIC: 'product-hub-grade-piece',
} as const;

/**
 * Chunk 09: the Strategy fit agent's extra tools. It reads the Strategy Agent's model (read-only)
 * and may raise a conflict with a decided statement, which code files on the strategy owner's
 * feed. No other agent's token carries them.
 */
export const HUB_STRATEGY_READ_TOOL = 'hub_strategy_statements';
export const HUB_STRATEGY_CONFLICT_TOOL = 'hub_flag_strategy_conflict';

/** The agents chunks 06 and 09 interview with (a piece's Settings `agent`). */
export const INTERVIEW_AGENTS = ['idea', 'strategy', 'prd'] as const;
export type InterviewAgent = (typeof INTERVIEW_AGENTS)[number];

export interface InterviewAgentSpec {
  /** Agents whose pieces must be locked before this one's interview starts (Settings agents). */
  buildsOn: readonly InterviewAgent[];
  /** Read for context when locked, without waiting for them. */
  readsIfLocked: readonly InterviewAgent[];
  /** The drafter and researcher (the critic is shared: INTERVIEW_TASK_IDS.CRITIC). */
  questionsTaskId: string;
  researcherTaskId: string;
  /** The `llm_usage` label of the drafter and researcher (the critic's is product_hub_grade_piece). */
  usageTask: string;
  /** Tools beyond HUB_TOOLS on this agent's run token. */
  extraTools: readonly string[];
}

/**
 * Piece order (chunk 09, build 1): the Opportunity case first; Strategy fit and the PRD once it
 * locks. The PRD reads Strategy fit when it has locked, but doesn't wait for it (a conflict can
 * hold Strategy fit for days on the strategy owner). One run per idea and one waiting card per
 * idea still hold: pieces take turns, in Settings' order.
 */
export const INTERVIEW_AGENT_SPECS: Record<InterviewAgent, InterviewAgentSpec> =
  {
    idea: {
      buildsOn: [],
      readsIfLocked: [],
      questionsTaskId: 'product-hub-interview-questions',
      researcherTaskId: 'product-hub-interview-researcher',
      usageTask: 'product_hub_interview',
      // Chunk 10q: reads the strategy's statements to propose the bet an idea serves.
      extraTools: [HUB_STRATEGY_READ_TOOL],
    },
    strategy: {
      buildsOn: ['idea'],
      readsIfLocked: [],
      questionsTaskId: 'product-hub-strategy-fit-questions',
      researcherTaskId: 'product-hub-strategy-fit-researcher',
      usageTask: 'product_hub_strategy_fit',
      extraTools: [HUB_STRATEGY_READ_TOOL, HUB_STRATEGY_CONFLICT_TOOL],
    },
    prd: {
      buildsOn: ['idea'],
      readsIfLocked: ['strategy'],
      questionsTaskId: 'product-hub-prd-questions',
      researcherTaskId: 'product-hub-prd-researcher',
      usageTask: 'product_hub_prd',
      extraTools: [],
    },
  };

export const isInterviewAgent = (a: unknown): a is InterviewAgent =>
  (INTERVIEW_AGENTS as readonly unknown[]).includes(a);

/**
 * A Strategy fit conflict (chunk 09): `open` while its card waits on the strategy owner's feed;
 * `not_filed` when no strategy owner with the Hub toggle could be asked; then answered, Not sure,
 * skipped, or withdrawn (the card was retired on the Strategy feed: the strategy moved). The migration
 * 1994710000000-CreateProductHubStrategyConflicts repeats these in its CHECK.
 */
export const STRATEGY_CONFLICT_STATUSES = [
  'open',
  'not_filed',
  'answered',
  'not_sure',
  'skipped',
  'withdrawn',
] as const;
export type StrategyConflictStatus =
  (typeof STRATEGY_CONFLICT_STATUSES)[number];
/**
 * Conflicts that hold their criterion: it isn't asked, and can't be met, meanwhile. A known
 * conflict with a decided statement never passes without the strategy owner's decision: Not sure
 * and Skip keep it held too (the first live eval locked a piece after a Not sure). Only an answer,
 * or the strategy changing under the card, releases it.
 */
export const CONFLICT_WAITING: readonly StrategyConflictStatus[] = [
  'open',
  'not_filed',
  'not_sure',
  'skipped',
];
/** The Strategy feed card's origin (`strategy_questions.originKind`, varchar). */
export const STRATEGY_CARD_ORIGIN = 'product_hub';
/** Its bench score: above any ranked card, so it takes the next free slot. */
export const STRATEGY_CARD_SCORE = 99;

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
  /**
   * Failed runs in a row after which the tick stops restarting an idea's interview (the first
   * failure plus two restarts); the idea page's Start again still works.
   */
  FAILED_RUNS_BEFORE_GIVING_UP: 3,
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
  /** Conflicts one run may raise on the strategy owner's feed (chunk 09). */
  CONFLICTS_PER_RUN: 2,
  /** Statements the Strategy fit agent reads (the model is small; this caps a runaway one). */
  STATEMENTS_MAX: 200,
  CONFLICT_REASON_MAX: 600,
} as const;

/**
 * "Outside the strategy bets" (Strategy fit's `names_bet`-style checks): a required
 * `answer_and_source` check the idea's owner answered with "it's outside the bets, because …".
 * No strategy statement can be its source, so the Hub's product owner decides in Needs you:
 * `open` while it waits on them (the check is held, as a conflict holds one), then `accepted` (a
 * code-check source meets the rule), `declined` (the owner's answer is withdrawn and the interview
 * asks them to name a bet), or `withdrawn` (no longer needed: the check was met or the piece locked
 * another way). The migration 1994830000000-CreateProductHubBetDecisions repeats these in its CHECK.
 */
export const BET_DECISION_STATUSES = [
  'open',
  'accepted',
  'declined',
  'withdrawn',
] as const;
export type BetDecisionStatus = (typeof BET_DECISION_STATUSES)[number];
/** `recordedByCheck` on the source evidence an accept records. */
export const BET_DECISION_CHECK = 'product_owner_accepted_outside_bets';
/**
 * `recordedByCheck` on the source code records when the owner's answer names a bet in the strategy
 * (`betNamedIn`): the bet's statement, so no "outside the bets" decision is raised.
 */
export const BET_NAMED_CHECK = 'owner_answer_names_strategy_bet';
/** `sourceRef` prefix of that evidence: the decision it came from. */
export const BET_DECISION_SOURCE_REF = 'bet_decision';
export const BET_DECISION_LIMITS = {
  REASON_MAX: 2000,
  NOTE_MAX: 500,
} as const;

/**
 * Why a card asks for the person's own words when a confirm draft had no finding behind it
 * (12-11): shown on the card in place of proposed answers.
 */
export const DEMOTED_CONFIRM_REASON =
  'Nothing I found answers this, so it needs your own words.';
