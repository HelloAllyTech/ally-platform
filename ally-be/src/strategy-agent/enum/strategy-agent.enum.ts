export enum StrategyElementStatus {
  UNKNOWN = 'unknown',
  HYPOTHESIS = 'hypothesis',
  DECIDED = 'decided',
}

export enum StrategySectionStatus {
  ACTIVE = 'active',
  RETIRED = 'retired',
}

export enum StrategyQuestionStatus {
  BENCH = 'bench',
  LIVE = 'live',
  ANSWERED = 'answered',
  SKIPPED = 'skipped',
  NOT_SURE = 'not_sure',
  SUPERSEDED = 'superseded',
}

/** Card formats (decision D12). The UI draws each; an unknown one falls back to pick_one. */
export enum StrategyQuestionFormat {
  PICK_ONE = 'pick_one',
  PICK_SEVERAL = 'pick_several',
  RANK = 'rank',
  THIS_VS_THAT = 'this_vs_that',
  SCALE = 'scale',
  ALLOCATE = 'allocate',
  YES_NO = 'yes_no',
}

/** Where a question came from (spec §7.1). */
export enum StrategyQuestionOrigin {
  ISSUE = 'issue',
  UNKNOWN = 'unknown',
  LOW_CONFIDENCE = 'low_confidence',
  RECHECK = 'recheck',
  DRIFT = 'drift',
  COMMENT = 'comment',
  STRUCTURE = 'structure',
  NOT_SURE_FOLLOWUP = 'not_sure_followup',
  ROADMAP_GOALS = 'roadmap_goals',
  /** Product Hub chunk 09: an idea's Strategy fit conflicts with a decided statement. */
  PRODUCT_HUB = 'product_hub',
}

/**
 * What a card's insight teaches (chunk 19). The last three are claims about Ally or the world, so an
 * insight of those kinds must cite evidence; the rest teach general ideas.
 */
export enum StrategyInsightKind {
  AI = 'ai',
  TECHNOLOGY = 'technology',
  PRODUCT = 'product',
  UX = 'ux',
  STRATEGY = 'strategy',
  PRINCIPLE = 'principle',
  ALLY = 'ally',
  USERS = 'users',
  MARKET = 'market',
}

export enum StrategyAnswerKind {
  ANSWER = 'answer',
  NOT_SURE = 'not_sure',
  SKIP = 'skip',
}

export enum StrategyEditKind {
  EDIT = 'edit',
  COMMENT = 'comment',
  /** The owner took a statement out of the strategy; it is kept and can come back. */
  REMOVE = 'remove',
  RESTORE = 'restore',
}

export enum StrategyIssueSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
}

export enum StrategyIssueStatus {
  OPEN = 'open',
  RESOLVED = 'resolved',
  DISMISSED = 'dismissed',
}

export enum StrategyRunKind {
  DISCOVERY = 'discovery',
  FAST = 'fast',
  DEEP = 'deep',
  DRIFT = 'drift',
  LESSONS = 'lessons',
  DIGEST = 'digest',
  THEMES = 'themes',
  /** Tag newly imported target organisations (chunk 12). */
  TARGETS_SORT = 'targets_sort',
  /** Research the next target organisations in the owner's focus segment (chunk 12). */
  TARGETS_RESEARCH = 'targets_research',
}

export enum StrategyRunTrigger {
  TOGGLE = 'toggle',
  ANSWER = 'answer',
  EDIT = 'edit',
  COMMENT = 'comment',
  SCHEDULE = 'schedule',
  MANUAL = 'manual',
}

export enum StrategyRunStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  DONE = 'done',
  FAILED = 'failed',
  ABANDONED = 'abandoned',
  BUDGET = 'budget',
}

/** Model roles the owner can point at different models (spec §9). */
export enum StrategyModelRole {
  INTERPRETER = 'interpreter',
  RESEARCHER = 'researcher',
  WRITER = 'writer',
  SELECTOR = 'selector',
  CRITIC = 'critic',
}

/** Job classes, in budget priority order (spec §9). */
export enum StrategyJobClass {
  FAST_PASS = 'fast_pass',
  QUESTIONS = 'questions',
  RESEARCH = 'research',
  DEEP_REVISION = 'deep_revision',
  DRIFT = 'drift',
}

export enum StrategyBudgetLevel {
  NORMAL = 'normal',
  DEGRADED = 'degraded',
  EXHAUSTED = 'exhausted',
}

export enum StrategyMemoryStatus {
  PROPOSED = 'proposed',
  ACTIVE = 'active',
  EXPIRED = 'expired',
}

/** What a target organisation mainly does (chunk 12). Set by the sorter from the owner's list. */
export enum StrategyTargetOrgType {
  CRISIS_LINE = 'crisis_line',
  COUNSELLING = 'counselling',
  PEER_SUPPORT = 'peer_support',
  COMMUNITY = 'community',
  TRAINING = 'training',
  ADVOCACY = 'advocacy',
  RESEARCH = 'research',
  FUNDER = 'funder',
  NETWORK = 'network',
  OTHER = 'other',
}

export enum StrategyTargetRegion {
  AFRICA = 'africa',
  SOUTH_ASIA = 'south_asia',
  ASIA_PACIFIC = 'asia_pacific',
  EUROPE = 'europe',
  LATIN_AMERICA = 'latin_america',
  MIDDLE_EAST = 'middle_east',
  NORTH_AMERICA = 'north_america',
  GLOBAL = 'global',
  UNKNOWN = 'unknown',
}

export enum StrategyTargetSize {
  SMALL = 'small',
  MEDIUM = 'medium',
  LARGE = 'large',
  UNKNOWN = 'unknown',
}

/** Whether the organisation trains counsellors, volunteers or helpline staff (Ally's core use). */
export enum StrategyTargetTrains {
  YES = 'yes',
  NO = 'no',
  UNKNOWN = 'unknown',
}

export enum StrategyTargetResearchStatus {
  DONE = 'done',
  /** The web had too little on it to judge. */
  NOT_FOUND = 'not_found',
  FAILED = 'failed',
}
