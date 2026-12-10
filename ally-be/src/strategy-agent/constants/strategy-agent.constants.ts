/**
 * Strategy Agent constants (docs/strategy-agent/spec.md). Defaults live here; the owner changes
 * the editable ones in Settings (strategy_agent_settings).
 */

/** IST is UTC+5:30, the platform's calendar for budgets and schedules (same as the PM agent). */
export const STRATEGY_IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Every llm_usage row the agent writes starts with this task label, so the budget can sum them. */
export const STRATEGY_USAGE_PREFIX = 'strategy_agent';

export const STRATEGY_DEFAULTS = {
  MONTHLY_BUDGET_USD: 200,
  MIN_MONTHLY_BUDGET_USD: 1,
  MAX_MONTHLY_BUDGET_USD: 5000,
  ANSWERS_PER_DEEP_PASS: 5,
  NIGHTLY_HOUR_IST: 2,
  DRIFT_WEEKDAY: 1,
  DIGEST_WEEKDAY: 1,
  DIGEST_HOUR_IST: 9,
  RECHECK_DAYS: 90,
} as const;

/** Budget levels (decision D7). */
export const STRATEGY_BUDGET = {
  /** From this share of the month's limit, background work stops and models drop a tier. */
  DEGRADED_AT: 0.8,
  /** A model the pricing table does not know reserves at this deliberately high rate. */
  UNPRICED_USD_PER_1M: { input: 5, output: 25 },
  /** Per-run caps, as a share of the monthly limit (a run never reserves more than this). */
  RUN_CAP_SHARE: {
    fast: 0.01,
    deep: 0.03,
    discovery: 0.12,
    drift: 0.04,
    lessons: 0.005,
    digest: 0.005,
    themes: 0.03,
    targets_sort: 0.02,
    targets_research: 0.03,
  },
  /** What one analytics_ask is assumed to cost: it bills its own model calls outside llm_usage. */
  ANALYTICS_ASK_USD: 0.05,
  /**
   * What one grounded web search (Gemini with Google Search) is assumed to cost on top of its
   * tokens: Gemini 2.x bills $35 per 1,000 grounded requests (util/web-grounding.ts). Charged only
   * when the search succeeds.
   */
  WEB_SEARCH_USD: 0.035,
} as const;

/** The feed (decision D16 / spec §7.5). */
export const STRATEGY_FEED = {
  LIVE: 10,
  BENCH_TARGET: 12,
  CANDIDATES_PER_DEEP_PASS: 30,
  /** Only this many top candidates get a researcher before ranking. */
  RESEARCH_PRECHECK_TOP: 6,
  MIN_OPTIONS: 2,
  MAX_OPTIONS: 6,
  MAX_TEXT: 500,
  MAX_FREE_TEXT: 2000,
  /** A skipped topic is down-weighted for this many days. */
  SKIP_COOLDOWN_DAYS: 14,
} as const;

/** Every card's insight (chunk 19): lengths, and how many recent insights the drafter sees. */
export const STRATEGY_INSIGHT = {
  MAX_TAKEAWAY: 200,
  MAX_DETAIL: 700,
  MAX_CONCEPT: 80,
  MIN_TAKEAWAY: 12,
  MAX_EVIDENCE: 4,
  /** Recent insights shown to the drafter, so it teaches something new each time. */
  RECENT_IN_CONTEXT: 40,
} as const;

/** Runtime limits for durable runs (spec §10). */
export const STRATEGY_RUNTIME = {
  /** A running run whose heartbeat is older than this is resumed by the reaper. */
  STALE_AFTER_MS: 5 * 60 * 1000,
  /** A run resumed this many times is abandoned. */
  MAX_RESUMES: 3,
  /** Postgres advisory lock key for the strategy agent's tick (any stable 32-bit integer). */
  ADVISORY_LOCK_KEY: 742_115_031,
  RESEARCHER_MAX_ITERATIONS: 8,
  RESEARCHER_MAX_TOKENS: 6000,
  STRUCTURED_MAX_TOKENS: 12000,
  /** The question designer drafts 30 cards, each with an insight (chunk 19), so it gets more room. */
  QUESTIONS_MAX_TOKENS: 16000,
  CALL_TIMEOUT_MS: 180_000,
  TOOL_RESULT_MAX_CHARS: 12_000,
  /** Answers kept verbatim in prompts; older ones are summarised. */
  RECENT_ANSWERS_IN_CONTEXT: 50,
} as const;

/** The starting structure (spec §4). The agent may propose changes; the owner approves each. */
export const STRATEGY_STARTING_SECTIONS: ReadonlyArray<{
  key: string;
  title: string;
  purpose: string;
}> = [
  {
    key: 'challenge',
    title: 'The core challenge',
    purpose:
      'The diagnosis: the one or two obstacles that matter most, stated plainly.',
  },
  {
    key: 'aspiration',
    title: 'Aspiration',
    purpose: 'What winning looks like in three to five years.',
  },
  {
    key: 'where_to_play',
    title: 'Where to play',
    purpose: 'Who we serve, and who first: segments, settings, geographies.',
  },
  {
    key: 'how_to_win',
    title: 'How we win',
    purpose: 'Why us: the advantage that makes those people choose us.',
  },
  {
    key: 'guiding_policy',
    title: 'Guiding policy',
    purpose: 'The overall approach that answers the challenge.',
  },
  {
    key: 'non_goals',
    title: "What we won't do",
    purpose: 'Explicit choices not to pursue, so the policy has edges.',
  },
  {
    key: 'bets',
    title: 'Bets and coherent actions',
    purpose: 'The few coordinated actions that carry out the policy.',
  },
  {
    key: 'capabilities',
    title: 'Capabilities we need',
    purpose: 'What we must be able to do, or build, for the bets to work.',
  },
  {
    key: 'measures',
    title: 'How we measure success',
    purpose: 'The few measures that say whether the strategy is working.',
  },
  {
    key: 'assumptions',
    title: 'Key assumptions',
    purpose: 'What must be true for this to work, and how sure we are.',
  },
];

/** The critic's rubric (spec §6). Keys are stored on issues. */
export const STRATEGY_RUBRIC: ReadonlyArray<{ key: string; check: string }> = [
  { key: 'real_challenge', check: 'A real, specific challenge is named.' },
  {
    key: 'real_choices',
    check: 'Choices are real: the opposite of each would also be plausible.',
  },
  {
    key: 'coherence',
    check: 'Actions follow from the guiding policy and support each other.',
  },
  { key: 'says_no', check: 'It says no to things.' },
  { key: 'evidence', check: 'It is consistent with the evidence.' },
  {
    key: 'consistency',
    check: "The owner's answers do not contradict each other.",
  },
  { key: 'measurable', check: 'Success is measurable.' },
  {
    key: 'feasible',
    check: "It is feasible with the team's capacity (from code activity).",
  },
  { key: 'structure', check: 'The structure itself still fits Ally.' },
];

/** AI task registry ids (src/llm/constants/ai-task-registry.constants.ts). */
export const STRATEGY_TASK_IDS = {
  INTERPRETER: 'strategy-agent-interpreter',
  RESEARCHER: 'strategy-agent-researcher',
  WEB_RESEARCHER: 'strategy-agent-web-researcher',
  WRITER: 'strategy-agent-writer',
  CRITIC: 'strategy-agent-critic',
  QUESTIONS: 'strategy-agent-questions',
  DRIFT: 'strategy-agent-drift',
  THEMES: 'strategy-agent-themes',
  TARGET_SORTER: 'strategy-agent-target-sorter',
  TARGET_FOCUS: 'strategy-agent-target-focus',
  TARGET_RESEARCHER: 'strategy-agent-target-researcher',
} as const;

/** Socket.IO namespace; events carry ids only (spec §10). */
export const STRATEGY_SOCKET = {
  NAMESPACE: '/strategy-agent',
  FEED_UPDATED: 'feed.updated',
  DOCUMENT_UPDATED: 'document.updated',
  STATE_UPDATED: 'state.updated',
} as const;

/** The de-identified roleplay themes' minimum group size (spec §5.3). */
export const STRATEGY_THEMES = {
  MIN_SESSIONS: 10,
  MIN_ORGS: 3,
  WINDOW_DAYS: 30,
  SESSIONS_SAMPLED: 120,
  MESSAGES_PER_SESSION: 24,
} as const;

/** Target organisations (chunk 12): the owner's list of organisations Ally wants as clients. */
export const STRATEGY_TARGETS = {
  /** Largest CSV accepted, and the most rows one upload may add. */
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  MAX_ROWS: 10_000,
  /** The whole list never grows past this. */
  MAX_ORGS: 20_000,
  /** Extra CSV columns kept per organisation, and the length of each value. */
  MAX_DETAIL_COLUMNS: 12,
  MAX_DETAIL_CHARS: 300,
  /** Organisations tagged in one sorter call. */
  SORT_BATCH: 50,
  /** Organisations researched in one run, and web searches allowed for each. */
  RESEARCH_PER_RUN: 25,
  SEARCHES_PER_ORG: 3,
  RESEARCH_MAX_ITERATIONS: 4,
  /** The share of the monthly limit research may use, by default and at most. */
  DEFAULT_RESEARCH_SHARE: 0.25,
  MAX_RESEARCH_SHARE: 0.5,
  /** A research run is queued on its own at most this often. */
  RESEARCH_EVERY_MS: 60 * 60 * 1000,
  /** Below this much research allowance left for the month, no research run starts. */
  MIN_RESEARCH_LEFT_USD: 0.5,
  PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 200,
} as const;
