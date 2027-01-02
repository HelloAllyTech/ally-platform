import { CONTEXT_SEARCHES_PER_RUN } from '../interview/research-sources';
import { CODEBASE_PLACES } from './codebase-lookup';
import type { PrdDocSectionKey } from '../prd-document/prd-document.constants';

/**
 * Chunk 13g (plan.md HP12): the weekly Opportunity generator. Every value is defined once here;
 * migration 1995960000000-CreateProductHubGenerator repeats the enums in its CHECKs.
 */

export const GENERATION_TRIGGERS = [
  'schedule',
  'manual',
  /** Piece 9: drafts the candidates a product owner gave a 👍. */
  'candidate',
  /** 12-23: the daily check found a note nobody's run has read (`Settings.dailyNotes`). */
  'new_notes',
  /** 12-25: the day is still short of `Settings.minPerDay`, so the agent looks again, wider. */
  'daily_min',
] as const;
export type GenerationTrigger = (typeof GENERATION_TRIGGERS)[number];

export const GENERATION_RUN_STATUSES = [
  'running',
  'finished',
  'failed',
  /** Nothing ran: the queue was full, the budget was spent, or there was nothing to read. */
  'skipped',
] as const;
export type GenerationRunStatus = (typeof GENERATION_RUN_STATUSES)[number];

export const GENERATED_DRAFT_STATES = [
  /** Piece 9: a one-card candidate waiting for the product owner's 👍 / 👎 / later. */
  'candidate',
  /** Piece 9: 👎, with a reason; the agent proposes it again only with new-source evidence. */
  'declined',
  /** Piece 9: "later": a later run may propose it again. */
  'later',
  /** Piece 9: nobody reacted before the next weekly run. */
  'lapsed',
  /** Its questions wait on people. */
  'asking',
  /** With the product owners (an `agent` row in product_hub_owner_decisions). */
  'with_owner',
  'accepted',
  /** Never reopened; the agent may propose the theme again only with new-source evidence. */
  'rejected',
  /** The gate refused it; the reason is on the row and in the run report. */
  'dropped',
  /**
   * 12-25: held to ask a person before it is written up or dropped (`waiting` says what for). It
   * takes no place in the product owners' queue; an answer puts it back in line.
   */
  'waiting',
] as const;
export type GeneratedDraftState = (typeof GENERATED_DRAFT_STATES)[number];

/** Settings › Hub agent: every source has its own switch (on by default, but Roadmap ideas). */
export const HUB_AGENT_SOURCES = [
  /** People's notes. */
  'notes',
  /** The product PM Agent's filings, copied in as notes, and its findings. */
  'pm_agent',
  'bug_hunter',
  'ux_signals',
  /** Report an issue: titles and stage only, never the reporter or their context. */
  'issue_reports',
  /** The web, through Gemini grounding on Google Search. */
  'web',
  /**
   * Roadmap ideas nobody has started, read in place as people's notes (owner, 12-16: for
   * testing the agent on real asks). Off unless switched on; never copied into notes.
   */
  'roadmap_ideas',
  // Piece 7 (owner, 12-18): every source can start a theme. Each is packed by ally-be as signals
  // in one shape (`PackedSignal`, signal-connectors.ts), on by default so we learn which help.
  /** Open Strategy questions: where the company is unsure. */
  'strategy_questions',
  /** What shipped: product updates and Builder outcomes. */
  'shipped',
  /** Answers to generated drafts' questions, and Hub interview answers. */
  'draft_answers',
  /** Questions Ally staff ask the Hub. */
  'hub_questions',
  /** Quality judges (language, drift, debrief quality, latency): aggregates only. */
  'quality_judges',
  /** Usage by partner organisation: counts only. */
  'org_usage',
  /**
   * The admin Analytics figures (usage, language quality, AI spend), looked up while a theme is
   * researched. Totals only: never a person, a session or its text.
   */
  'analytics',
  /**
   * What Ally already has: the product catalogue, the code, the developer wiki and pull requests
   * merged lately. Looked up just before a draft is written; context, never evidence.
   */
  'codebase',
  /**
   * 12-31: Ally's own product, UX and learning-design guidance (the Context Library), looked up in
   * a PRD session. How to do something, never evidence that someone has a problem.
   */
  'context_library',
  // 12-30: from the PM Agent's lanes, so that one agent reads everything. Packed as signals.
  /** What each AI job costs to run: totals only. */
  'ai_costs',
  /** The weekly report of unused code, by part. */
  'unused_code',
  /**
   * 12-30: what changed at the organisations and places outside Ally the agent follows
   * (`watch-list/`). Context, never evidence. Off: nothing is looked up either.
   */
  'watch_list',
] as const;

export type HubAgentSource = (typeof HUB_AGENT_SOURCES)[number];

/** What a signal may name as its source: the switches, plus rejection feedback and Opportunities. */
export const SIGNAL_SOURCES = [
  ...HUB_AGENT_SOURCES,
  'feedback',
  'opportunity',
] as const;
export type SignalSource = (typeof SIGNAL_SOURCES)[number];

export const RECIPIENT_REASONS = [
  'author',
  'expertise',
  'similar_work',
] as const;
export type RecipientReason = (typeof RECIPIENT_REASONS)[number];

/** The generator's tools on the shared gateway, under the Hub agent (`product_hub_agent`). */
export const GENERATOR_TOOLS = {
  BUG_FINDINGS: 'hub_gen_bug_findings',
  UX_SIGNALS: 'hub_gen_ux_signals',
  ISSUE_REPORTS: 'hub_gen_issue_reports',
  PM_FINDINGS: 'hub_gen_pm_findings',
  WEB_SEARCH: 'hub_gen_web_search',
  ANALYTICS: 'hub_gen_analytics',
  ASK_ANALYTICS: 'hub_gen_ask_analytics',
  CODEBASE: 'hub_gen_codebase',
  CONTEXT_LIBRARY: 'hub_gen_context_library',
  RENEW_TOKEN: 'hub_gen_renew_token',
  SUBMIT: 'submit_drafts',
} as const;

/** `figures` → the research tool behind it: the numbers the admin Analytics page shows. */
export const GENERATOR_FIGURES = {
  usage: 'analytics_usage',
  language_quality: 'analytics_language_quality',
  ai_spend: 'analytics_ai_spend',
} as const;

/**
 * Sources that say how big a problem is, not that someone has it. However many of their figures
 * a draft cites they count once toward the evidence bar, and they never reopen a rejected theme:
 * a figure can be looked up for any theme.
 */
export const SIZING_SOURCES: ReadonlySet<string> = new Set(['analytics']);

/**
 * Sources that say what exists, at Ally or elsewhere, not that someone has a problem (12-23). A draft may cite
 * them, but they count for nothing: not toward the evidence bar, not as the new source that
 * reopens a rejected theme, not toward a check being met, and not in what the Hub learns.
 */
export const CONTEXT_SOURCES: ReadonlySet<string> = new Set([
  'codebase',
  'context_library',
  'watch_list',
]);

/**
 * What the researcher model reads about each read tool (12-16: ally-be sent none, so prod runs
 * researched nothing; ally-ai offers the model only the tools listed in the start body).
 */
const QUERY_SCHEMA = (required: boolean) => ({
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Words to search for' },
  },
  required: required ? ['query'] : [],
});
export const GENERATOR_TOOL_DEFS: Record<
  string,
  { description: string; input_schema: Record<string, unknown> }
> = {
  [GENERATOR_TOOLS.BUG_FINDINGS]: {
    description: "Search Bug Hunter's findings (crashes, errors, counts).",
    input_schema: QUERY_SCHEMA(false),
  },
  [GENERATOR_TOOLS.UX_SIGNALS]: {
    description: 'Search UX signals (usage patterns, drop-offs), aggregates.',
    input_schema: QUERY_SCHEMA(false),
  },
  [GENERATOR_TOOLS.ISSUE_REPORTS]: {
    description: 'Search Report an issue reports: titles and stage only.',
    input_schema: QUERY_SCHEMA(false),
  },
  [GENERATOR_TOOLS.PM_FINDINGS]: {
    description: "Search the product PM Agent's findings.",
    input_schema: QUERY_SCHEMA(false),
  },
  [GENERATOR_TOOLS.WEB_SEARCH]: {
    description: 'Search the web (Gemini grounded on Google Search).',
    input_schema: QUERY_SCHEMA(true),
  },
  [GENERATOR_TOOLS.ANALYTICS]: {
    description:
      "Look up Ally's own figures to see how many people a problem touches: usage (active learners, " +
      'completed roleplays, roleplays by language), language_quality (roleplay language errors by language) ' +
      'or ai_spend (cost by AI task). Totals only; every figure states its dates.',
    input_schema: {
      type: 'object',
      properties: {
        figures: { type: 'string', enum: Object.keys(GENERATOR_FIGURES) },
        range: {
          type: 'string',
          enum: ['30d', '90d', '12m'],
          description: 'The period; 90d when left out',
        },
        languages: {
          type: 'array',
          items: { type: 'string' },
          description: 'language_quality only: the languages to read',
        },
      },
      required: ['figures'],
    },
  },
  [GENERATOR_TOOLS.ASK_ANALYTICS]: {
    description:
      'Ask the Analytics Agent one question the fixed figures do not answer, to see how big a problem is: ' +
      '"How many learners started a roleplay in Tamil in the last 90 days, and how many finished it?" ' +
      'It answers with totals about groups, never about a person, and says no when it cannot. Ask only ' +
      'what would change how big the problem looks.',
    input_schema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description:
            'One plain question about totals, naming the period and the group',
        },
      },
      required: ['question'],
    },
  },
  [GENERATOR_TOOLS.CODEBASE]: {
    description:
      'Look up what Ally already has. where: manual (the Product Manual: what people can see and do today, ' +
      'screen by screen), product (capabilities, screens, AI tasks, tables; often only names), ' +
      'wiki (how a feature works), changes (pull requests merged in the last four months) code (the ' +
      'lines that mention the words) or file (a part of one file, to see how it works: its path as code gives ' +
      'it, "ally-be/src/…/x.ts", with ":120" to start at a line). Finding nothing is not proof that something does not exist.',
    input_schema: {
      type: 'object',
      properties: {
        where: { type: 'string', enum: [...CODEBASE_PLACES] },
        query: {
          type: 'string',
          description:
            'Two to four plain words, e.g. "supervisor weekly report"; for file, the path',
        },
      },
      required: ['where', 'query'],
    },
  },
  [GENERATOR_TOOLS.CONTEXT_LIBRARY]: {
    description:
      "Search Ally's Context Library: guidance on product, UX, engineering and learning design, and lessons " +
      'from earlier work. Use it for how something should be done. It is never evidence that someone has a ' +
      'problem, and an empty result says nothing about what the library holds.',
    input_schema: {
      type: 'object',
      properties: {
        queries: {
          type: 'array',
          items: { type: 'string' },
          description:
            'One to four short searches that each describe a situation, e.g. "giving feedback right after practice"',
        },
      },
      required: ['queries'],
    },
  },
};

/** The read tools each source switch gives the run (notes arrive packed, not through a tool). */
const SOURCE_TOOL: Record<HubAgentSource, string | null> = {
  notes: null,
  pm_agent: GENERATOR_TOOLS.PM_FINDINGS,
  bug_hunter: GENERATOR_TOOLS.BUG_FINDINGS,
  ux_signals: GENERATOR_TOOLS.UX_SIGNALS,
  issue_reports: GENERATOR_TOOLS.ISSUE_REPORTS,
  web: GENERATOR_TOOLS.WEB_SEARCH,
  roadmap_ideas: null,
  // Piece 7: packed as signals at the run's start, never read through a tool.
  strategy_questions: null,
  shipped: null,
  draft_answers: null,
  hub_questions: null,
  quality_judges: null,
  org_usage: null,
  ai_costs: null,
  unused_code: null,
  watch_list: null,
  analytics: GENERATOR_TOOLS.ANALYTICS,
  codebase: GENERATOR_TOOLS.CODEBASE,
  context_library: GENERATOR_TOOLS.CONTEXT_LIBRARY,
};
/** The Analytics Agent is still working on this question: ask it again (ally-ai's desk does). */
export const ANALYTICS_NOT_YET = 'analytics_not_yet';

/** The analytics switch gives two: the fixed figures, and a question to the Analytics Agent. */
export const toolsOfSource = (source: HubAgentSource): string[] => {
  const first = SOURCE_TOOL[source];
  if (!first) return [];
  return source === 'analytics'
    ? [first, GENERATOR_TOOLS.ASK_ANALYTICS]
    : [first];
};

/** Each tool's sourceRef prefix (`<prefix>:<id>`), which the gate checks a signal against. */
export const SOURCE_REF_PREFIX = {
  note: 'note',
  /** A Roadmap idea read in place: `idea:<ideaId>`, the draft's link back to it. */
  idea: 'idea',
  feedback: 'decision',
  opportunity: 'opportunity',
  bug_hunter: 'bug_finding',
  ux_signals: 'ux_signal',
  issue_reports: 'issue_report',
  pm_agent: 'pm_finding',
  web: 'web',
  strategy_questions: 'strategy_question',
  shipped: 'shipped',
  draft_answers: 'draft_answer',
  hub_questions: 'hub_question',
  quality_judges: 'judge',
  org_usage: 'org_usage',
  ai_costs: 'ai_cost',
  unused_code: 'unused_code',
  watch_list: 'watch',
  analytics: 'analytics',
  codebase: 'codebase',
  /** The interview's own prefix, so a PRD opens the item in the Context Library. */
  context_library: 'context',
} as const;

/**
 * The owner's defaults (2026-12-15). Off until the owner has tested it; weekly, Monday morning
 * IST; N = 5; at most 5 drafts waiting; $30 a month, a run's cap = monthly ÷ 4; evidence bar 2
 * signals (12-18: no note required); exploration 1 in 5; 7 days before unanswered questions go
 * to the product owner; every source on.
 */
export const HUB_AGENT_DEFAULTS = {
  enabled: false,
  /**
   * 12-24 (owner): one decision. The agent drafts its own strongest candidates, best score first,
   * as many as `queueMax` has room for, and each draft goes straight to the product owners. Nobody
   * sees a candidate card. Off = the cards come first (`candidateCards`).
   */
  autoDraft: true,
  /**
   * 12-25: whether the lessons and the accepted examples are read when a proposal is written. On
   * (owner), though the evals showed no gain: 28 of 28 drafts passed at the first try with and
   * without them. Lessons are collected either way.
   */
  useLessons: true,
  /**
   * 12-30 (owner): this agent does the PM Agent's work, so the PM Agent starts nothing while both
   * this and `enabled` are on (`pm-agent/service/pm-agent-takeover.service.ts`).
   */
  runsPmJobs: false,
  /**
   * Piece 9 (design, 12-18): each weekly run proposes one-card candidates; only the ones a product
   * owner gives a 👍 are drafted. Off = the run writes drafts directly, as before.
   */
  candidateCards: true,
  /** Piece 9: about 15-20 candidates a run. */
  candidatesPerRun: 15,
  /**
   * Piece 8: each batch's split, in percent: lanes (a decided bet or measure), emerging (strong
   * evidence that fits no lane), wildcard (deliberately unusual). People change it on purpose;
   * feedback never moves it. Sandeep to confirm (12-18).
   */
  bucketLane: 60,
  bucketEmerging: 30,
  bucketWildcard: 10,
  /** Piece 8: hypothesis bets count as lanes too, as Strategy fit counts both until Sandeep decides. */
  laneHypotheses: true,
  /** Piece 10: an emerging theme is offered as a strategy after this many accepted Opportunities… */
  promotionAccepts: 3,
  /** …from at least this many kinds of source. */
  promotionSources: 2,
  /** Piece 10: "Not yet" on "Could this be a strategy?" asks again after this many weeks. */
  strategyAskAgainWeeks: 4,
  /** Piece 10: a lane with nothing accepted for this many weeks is reported to Strategy. */
  laneSilentWeeks: 8,
  /**
   * 12-23 (owner): on the other days, from the same hour, a run starts when someone has written a
   * note since the last finished run (at most one a day; no new note, no run and no spend).
   */
  dailyNotes: true,
  /** 0 = Sunday … 1 = Monday (IST). */
  weekday: 1,
  /** The IST hour the run starts from on that day. */
  hourIst: 9,
  maxDrafts: 5,
  /**
   * 12-25 (owner): Opportunities a day (IST) that reach the product owners. Below `minPerDay` the
   * agent looks once more, wider; still short, it proposes fewer and says why (`today`). It never
   * lowers the evidence bar to get there. At `maxPerDay` it stops until tomorrow. 0 = no minimum.
   */
  minPerDay: 5,
  maxPerDay: 20,
  /**
   * 12-25 (owner): questions one Opportunity asks people. Past the most, what is left is an open
   * question in the PRD. The least is an aim for a draft, and hands an interview's person more of
   * the checks the agent would have written.
   */
  questionsMin: 0,
  questionsMax: 5,
  /**
   * 12-29 (owner): questions a day put in front of someone who decides, from every agent and
   * colleague together (`question-budget/`). The rest wait and compete again the next day.
   */
  questionsPerDay: 10,
  /** At least `maxPerDay` unless someone set it lower (it was 5 until 12-25). */
  queueMax: 20,
  monthlyUsd: 30,
  /**
   * 12-30 (owner): one monthly budget for every agent: the Hub's, the PM Agent and the Strategy
   * Agent (`llm-agent/service/agents-budget.service.ts`). 0: each keeps to its own limit.
   */
  sharedMonthlyUsd: 0,
  evidenceMinSignals: 2,
  /** 12-18 (owner): a theme needs no note; every source can start one (piece 7). */
  evidenceMinPersonNotes: 0,
  /** One draft in this many may be exploration (0 = none). */
  explorationOneIn: 5,
  questionDays: 7,
  sources: {
    notes: true,
    pm_agent: true,
    bug_hunter: true,
    ux_signals: true,
    issue_reports: true,
    web: true,
    roadmap_ideas: false,
    strategy_questions: true,
    shipped: true,
    draft_answers: true,
    hub_questions: true,
    quality_judges: true,
    org_usage: true,
    ai_costs: true,
    unused_code: true,
    watch_list: true,
    analytics: true,
    codebase: true,
    context_library: true,
  } as Record<HubAgentSource, boolean>,
  /**
   * Piece 10: how much one signal of each source counts when ranking (1 = as much as any other).
   * Changed only when a product owner confirms the learning job's proposal, or by hand.
   */
  sourceWeights: {} as Partial<Record<HubAgentSource, number>>,
  /** Piece 10: theme moves a product owner confirmed: theme key → lane, emerging or out. */
  themeBuckets: {} as Record<string, ThemeBucketMove>,
};
export type HubAgentSettings = typeof HUB_AGENT_DEFAULTS;

export const THEME_BUCKET_MOVES = ['lane', 'emerging', 'out'] as const;
export type ThemeBucketMove = (typeof THEME_BUCKET_MOVES)[number];
export const SOURCE_WEIGHT_BOUNDS: [number, number] = [0, 3];
export const CANDIDATE_BUCKETS = ['lane', 'emerging', 'wildcard'] as const;
export type CandidateBucket = (typeof CANDIDATE_BUCKETS)[number];

/** Piece 8: the Strategy sections whose decided statements are lanes, and the non-goals. */
export const LANE_SECTIONS = ['aspiration', 'bets', 'measures'] as const;
export const NON_GOAL_SECTION = 'non_goals';

/** Piece 9: a 👎's reasons (design, "Rejection reasons are a fixed choice plus free text"). */
export const CANDIDATE_DECLINE_REASONS = [
  { key: 'off_strategy', label: 'Off strategy' },
  { key: 'not_enough_evidence', label: 'Not enough evidence' },
  { key: 'duplicate', label: 'Duplicate' },
  { key: 'too_small', label: 'Too small' },
  { key: 'wrong_timing', label: 'Wrong timing' },
  { key: 'already_handled', label: 'Already being handled' },
] as const;
export type CandidateDeclineReason =
  (typeof CANDIDATE_DECLINE_REASONS)[number]['key'];
export const CANDIDATE_REACTIONS = ['up', 'down', 'later'] as const;
export type CandidateReaction = (typeof CANDIDATE_REACTIONS)[number];

/** What each number in Settings › Hub agent may be set to (inclusive). */
export const HUB_AGENT_BOUNDS = {
  weekday: [0, 6],
  hourIst: [0, 23],
  maxDrafts: [1, 10],
  minPerDay: [0, 20],
  maxPerDay: [1, 20],
  questionsMin: [0, 5],
  questionsMax: [1, 20],
  questionsPerDay: [1, 30],
  queueMax: [1, 50],
  monthlyUsd: [0, 200],
  sharedMonthlyUsd: [0, 1000],
  evidenceMinSignals: [2, 10],
  evidenceMinPersonNotes: [0, 5],
  explorationOneIn: [0, 10],
  questionDays: [1, 30],
  candidatesPerRun: [5, 30],
  bucketLane: [0, 100],
  bucketEmerging: [0, 100],
  bucketWildcard: [0, 100],
  promotionAccepts: [2, 10],
  promotionSources: [1, 5],
  strategyAskAgainWeeks: [1, 26],
  laneSilentWeeks: [2, 26],
} as const satisfies Partial<Record<keyof HubAgentSettings, [number, number]>>;

/**
 * Piece 12 (12-18): drafts answer the Opportunity case criteria and pick an idea type, so an
 * accepted draft becomes an idea with the same pieces as a manual one. Needs ally-ai with
 * `caseCriteria` (released first): an older ally-ai answers PRD sections, which the gate drops.
 * With no case piece in Settings, runs send PRD sections as before.
 */
export const GENERATOR_CASE_DRAFTS = true;

/** The PRD sections every draft must fill (keys from prd-document.constants.ts). */
export const GENERATOR_PRD_SECTIONS: readonly PrdDocSectionKey[] = [
  'summary',
  'problem',
  'users',
  'goal',
  'scope',
  'success',
  'evidence',
  'openQuestions',
];

export const GENERATOR_LIMITS = {
  /** A run with less than this left this month does not start. */
  MIN_RUN_USD: 0.05,
  /** What working one idea out may cost, its Analytics questions included; never over a run's cap. */
  SESSION_USD: 6,
  /** How far back the packer reads notes and rejection feedback. */
  NOTES_LOOKBACK_DAYS: 120,
  /** 12-25: how many times further back the daily minimum's second look reads. */
  WIDER_LOOKBACK: 2,
  /**
   * A note posted while a run was packing may have missed it, so "new since the last run" starts
   * this much before it. One it did read costs nothing: ally-ai ends a run with nothing new unspent.
   */
  NEW_NOTES_OVERLAP_MS: 5 * 60_000,
  FEEDBACK_LOOKBACK_DAYS: 365,
  NOTES_MAX: 2000,
  FEEDBACK_MAX: 500,
  OPPORTUNITIES_MAX: 400,
  PEOPLE_MAX: 200,
  GOALS_MAX: 80,
  NOTE_BODY_MAX: 4000,
  /** Piece 7: signals one source packs per run, newest first, and how far back it looks. */
  SIGNALS_PER_SOURCE: 60,
  SIGNALS_LOOKBACK_DAYS: 56,
  SIGNAL_OBSERVED_MAX: 600,
  /** A run that never called submit_drafts is failed after this. */
  RUN_STALE_MS: 3 * 60 * 60_000,
  /** A run may renew its 15-minute token for this long from its start. */
  RENEW_LIFETIME_MS: 2 * 60 * 60_000,
  /** ally-ai answers the start at once and runs in the background. */
  START_TIMEOUT_MS: 30_000,
  THEME_KEY_MAX: 120,
  TITLE_MIN: 3,
  TITLE_MAX: 200,
  SUMMARY_MAX: 600,
  SUMMARY_SENTENCES_MAX: 2,
  PRD_SECTION_MAX: 8000,
  SIGNALS_MAX: 60,
  QUOTE_MAX: 1000,
  SOURCE_REF_MAX: 600,
  /**
   * A signal's ref within a draft. A packed signal's is `sig:` + its source ref, so it fits any
   * source ref (12-18: `sig:draft_answer:<draft>:<question>` is ~90 characters).
   */
  SIGNAL_REF_MAX: 700,
  CLAIMS_MAX: 60,
  CLAIM_MAX: 2000,
  /** One checklist result's reason. */
  CHECKLIST_WHY_MAX: 300,
  /** More than Settings can ask for; `questionsMax` is what a draft keeps. */
  QUESTIONS_MAX: 20,
  QUESTION_MAX: 500,
  ANSWERS_MIN: 2,
  ANSWERS_MAX: 4,
  ANSWER_OPTION_MAX: 300,
  RECIPIENTS_MAX: 6,
  WATCHING_MAX: 30,
  /** 12-24: the most topics one run may file its notes under. */
  NOTE_TOPICS_MAX: 400,
  /** Themes left out that a run's report keeps (12-25: at 50 a daily run lost the rest). */
  DROPPED_MAX: 400,
  /** Runs a picked candidate gets when they end without judging it. */
  WRITE_UP_TRIES: 3,
  /** 12-25: accepted proposals read, to pick a few that differ as examples. */
  EXAMPLES_READ: 10,
  /** The newest decisions read to see how the lessons do, over all of them. */
  LESSON_OUTCOMES_READ: 60,
  REPORT_TEXT_MAX: 600,
  /** A person's own answer, and a pass's note. */
  ANSWER_MAX: 2000,
  PASS_NOTE_MAX: 300,
  /** Items one read tool returns. */
  TOOL_ITEMS_MAX: 25,
  /** Grounded web searches one run may make. */
  WEB_SEARCHES_PER_RUN: 8,
  /** GitHub searches one run may make: they share the token's 10 a minute with the interviews. */
  CODEBASE_SEARCHES_PER_RUN: 40,
  /** Context Library searches one run may make; the shared lookup allows as many. */
  CONTEXT_SEARCHES_PER_RUN,
  /**
   * Questions to the Analytics Agent a run may ask. What each cost is added to the run's spend; one
   * whose cost isn't known counts as `ANALYTICS_QUESTION_USD`.
   */
  ANALYTICS_QUESTIONS_PER_RUN: 80,
  ANALYTICS_QUESTION_USD: 0.02,
  ANALYTICS_QUESTION_MAX: 600,
  /** 01-01: asked at the same time by one run; the others wait their turn. */
  ANALYTICS_AT_ONCE: 6,
  /** How long one call waits for an answer that is being worked out before it says "not yet". */
  ANALYTICS_WAIT_MS: 45_000,
  /** Under ally-ai's 60 s for one tool call. */
  ANALYTICS_QUESTION_TIMEOUT_MS: 45_000,
  /** PM Agent filings copied in as notes per tick. */
  PM_COPY_BATCH: 50,
  /** Runs the report list shows. */
  RUNS_LIST_MAX: 30,
  /** Near-duplicate: word overlap with an open or rejected Opportunity's title. */
  DUPLICATE_OVERLAP: 0.8,
  /** Piece 9: a candidate's card fields. */
  CARD_WHY_MAX: 300,
  CARD_SIZE_MAX: 160,
  CARD_EVIDENCE_MAX: 400,
  CARD_LABELS_MAX: 4,
  CANDIDATE_SIGNALS_MAX: 60,
  REACTION_NOTE_MAX: 1000,
  LANES_MAX: 30,
  NON_GOALS_MAX: 20,
  /** Piece 10: the learning job waits for this many decisions (reactions, accepts, rejects). */
  LEARNING_MIN_DECISIONS: 30,
  CANDIDATES_LIST_MAX: 200,
  NEAR_DUPLICATE_OVERLAP: 0.6,
} as const;

/** The shared scheduler's tick: schedule, sweep stale runs, move drafts on, copy PM filings. */
export const GENERATOR_TICK = {
  interval: '15min',
  task: 'product_hub_generator',
} as const;

/** AI task registry row for ally-be's own web searches (ally-ai's run is `product-hub-generator`). */
export const GENERATOR_WEB_TASK_ID = 'product-hub-generator-web';

/** How a person is named on a generated draft: the Hub agent wrote it. */
export const HUB_AGENT_AUTHOR = 'Hub agent';
/** The Hub agent's sections of an accepted PRD name no person: no user has id 0. */
export const HUB_AGENT_EDIT_USER_ID = 0;

/** 12-17: the generator's model roles in ally-ai (`ROLE_DEFAULTS` in runtime.py), each on the Hub's drafter. */
export const GENERATOR_MODEL_ROLES = [
  'agent',
  'namer',
  'researcher',
  'drafter',
  'reviewer',
  /** Pieces 8-9: the weekly candidates run's agent, and the card writer. */
  'scout',
  'carder',
] as const;

/**
 * 12-31 (owner): one-page PRDs are planned, thought through and written by a stronger model than the
 * Hub's everyday one, unless Settings or the prompt picks another. The research agents stay on that.
 */
export const GENERATOR_WRITER_MODEL = 'gpt-5.4';

/**
 * 01-01: the desks of a plan or a session. The everyday model told what it read in its own words
 * instead of quoting it, and half of its answers could not be kept.
 */
export const GENERATOR_DESK_MODEL = 'gpt-5.4-mini';

/**
 * 12-29: the critic reads every one-page PRD, on a model from another company than the drafter's, so
 * it doesn't share its blind spots. The first pair whose vendor differs is used. Beside
 * `GENERATOR_WRITER_MODEL` it is the first pair (01-01): the marks that let a PRD through were set,
 * and measured, with that one.
 */
export const GENERATOR_CRITIC_MODELS = [
  { model: 'gpt-5.4', backup: 'gpt-5.4-mini' },
  { model: 'gemini-3-flash-preview', backup: 'gemini-2.5-flash' },
] as const;
