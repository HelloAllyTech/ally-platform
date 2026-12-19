/**
 * The Hub agent's front door (chunk 10c): the composer's readings, the classifier, the Hub agent's
 * runs, its read tools and the allowlist of actions it may take for the asker. Every value is
 * defined once here; the migration's CHECKs repeat the enums.
 */
import { HUB_GOOGLE_MODELS } from '../hub-models';

/**
 * What the composer reads a message as. `broken` (chunk 10l) is offered to the classifier only
 * while the Hub setting `composerReportsBugs` is on: such a message is filed as a bug through the
 * sidebar's bug-reports service, never captured as a Hub idea.
 */
export const COMPOSER_LABELS = [
  'idea',
  'question',
  'request',
  'broken',
] as const;
export type ComposerLabel = (typeof COMPOSER_LABELS)[number];

/** The labels the classifier is offered while the bug kind is off (chunk 10c's three). */
export const BASE_COMPOSER_LABELS: readonly ComposerLabel[] = [
  'idea',
  'question',
  'request',
];

/**
 * 12-15 (owner): Home's capture control. The person picks the kind, so no classifier reads the
 * message: a note is saved (never answered), an Opportunity is captured and interviewed as an idea,
 * a question is answered, a bug goes to Bug Hunter.
 */
export const COMPOSER_KINDS = [
  'note',
  'opportunity',
  'question',
  'bug',
] as const;
export type ComposerKind = (typeof COMPOSER_KINDS)[number];

/** 12-18: Home's one box. The decision model reads the kind (`hub-kind-reader.ts`). */
export const AUTO_KIND = 'auto';

/** The reading a picked kind stands for (a note has none: it never reaches the composer's paths). */
export const KIND_READING: Record<
  Exclude<ComposerKind, 'note'>,
  ComposerLabel
> = {
  opportunity: 'idea',
  question: 'question',
  bug: 'broken',
};

/**
 * A decision row's label: a reading, `note` for a note saved (picked, or read by Home's one box),
 * or `unsure` when the one box asked the person instead of acting (12-18).
 */
export type DecisionLabel = ComposerLabel | 'note' | 'unsure';

/** Logged in a decision's `error` when the person picked the kind (no model was asked). */
export const PICKED_KIND = 'picked';

/** The classifier's kinds. Chunk 13 adds its event wake-up kind here. */
export const CLASSIFIER_KINDS = ['composer_intent'] as const;
export type ClassifierKind = (typeof CLASSIFIER_KINDS)[number];

/** What the person did after a reading: undo it, switch it, or nothing. */
export const DECISION_OUTCOMES = ['undo', 'switch', 'none'] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];

export const AGENT_MODES = ['answer', 'request'] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

export const AGENT_RUN_STATUSES = [
  'running',
  'finished',
  'budget_spent',
  'failed',
] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

/** The gateway agent name in the run token. */
export const HUB_AGENT_GATEWAY = 'product_hub_agent';

/** Read tools: every answer and request run gets these. */
export const HUB_AGENT_READ_TOOLS = [
  'hub_search',
  'hub_read_idea',
  'hub_read_opportunity',
  'hub_read_activity',
  'hub_waiting_on_me',
  'hub_read_old_roadmap',
  'hub_pass_options',
] as const;

/**
 * hub-qa 12-11: read-only sources the Hub agent shares with the interview researcher
 * (`HubResearchSources`, same tool names and definitions). Each goes into a run's token only when
 * the asker may open the screen that shows it (`HubAgentSourceAccess`): the Product Manual, and
 * the admin Analytics aggregates (usage, language quality, AI spend).
 */
export const HUB_AGENT_MANUAL_TOOLS = ['manual_search', 'manual_read'] as const;
export const HUB_AGENT_ANALYTICS_TOOLS = [
  'analytics_usage',
  'analytics_language_quality',
  'analytics_ai_spend',
] as const;
export const HUB_AGENT_SOURCE_TOOLS = [
  ...HUB_AGENT_MANUAL_TOOLS,
  ...HUB_AGENT_ANALYTICS_TOOLS,
] as const;
export type HubAgentSourceTool = (typeof HUB_AGENT_SOURCE_TOOLS)[number];

/**
 * The allowlist (PRD §10.3 "only when a person asks"): each calls the same service method the
 * screens call, as the asker. Nothing else can be done; a new action is added here, in code, with
 * its toggle-off test.
 */
export const HUB_AGENT_ACTIONS = [
  'hub_start_interview',
  'hub_pass_question',
  'hub_close_idea',
  'hub_link_ideas',
] as const;
export type HubAgentAction = (typeof HUB_AGENT_ACTIONS)[number];

/** Which actions can be undone, and how (the reply offers Undo only for these). */
export const UNDOABLE_ACTIONS: ReadonlySet<HubAgentAction> = new Set([
  /** Back to Not started (the idea page's own "not now" path). */
  'hub_start_interview',
  'hub_close_idea',
  'hub_link_ideas',
]);

/** The one "I can't" tool: the agent names what was asked; code answers with where to do it. */
export const HUB_AGENT_CANNOT = 'hub_cannot_do';

export const FRONT_DOOR_LIMITS = {
  WORDS_MAX: 4000,
  /** What reaches the classifier: the words, capped. */
  CLASSIFY_INPUT_CHARS: 1500,
  /**
   * Chunk 10q: Gemini 3 counts its thinking in this cap. At 60 the reply could end before any
   * JSON, and the owner's idea read as a question; the visible answer is still one short line.
   */
  CLASSIFY_MAX_TOKENS: 1024,
  CLASSIFY_TIMEOUT_MS: 10_000,
  /** Below this the reading is `question` (PRD §10.1: the safe side). */
  MIN_CONFIDENCE: 0.6,
  /**
   * 12-18, Home's one box: the decision model's top kind needs this probability to act on;
   * below it nothing happens and the person picks (Save as note, Ask the Hub, Report a bug).
   */
  AUTO_MIN_P: 0.6,
  /** Classifier calls per person per IST day; past it, every message is read as a question. */
  DAILY_CLASSIFY_CAP: 300,
  /** Per run: the Hub agent's cap, as for the interviews' fast pass. */
  ANSWER_CAP_USD: 0.08,
  REQUEST_CAP_USD: 0.08,
  /** Per person per IST day, summed from the runs' recorded cost. */
  DAILY_AGENT_USD: 2,
  /** Per calendar month, all people: the Hub agent's share of the Hub budget. */
  MONTHLY_AGENT_USD: 40,
  AGENT_MAX_TOKENS: 900,
  AGENT_MAX_STEPS: 6,
  RUN_TIMEOUT_MS: 120_000,
  /** A run left running longer than this is failed by the next one. */
  STALE_RUN_MS: 5 * 60_000,
  /** Search. */
  SEARCH_QUERY_MAX: 200,
  SEARCH_SCAN: 400,
  SEARCH_RESULTS: 12,
  ACTIVITY_MAX: 100,
  /** Citations an answer may carry. */
  CITATIONS_MAX: 8,
  ANSWER_MAX: 2000,
} as const;

/** AI task registry rows (`taskId`). */
export const PRODUCT_HUB_COMPOSER_INTENT_TASK_ID =
  'product-hub-composer-intent';
export const PRODUCT_HUB_AGENT_TASK_ID = 'product-hub-agent';

/** The classifier's model and its backup: Google only (chunk 10q, owner 12-10). No temperature. */
export const CLASSIFIER_MODEL = HUB_GOOGLE_MODELS.DRAFTER;
export const CLASSIFIER_BACKUP_MODEL = HUB_GOOGLE_MODELS.BACKUP;
