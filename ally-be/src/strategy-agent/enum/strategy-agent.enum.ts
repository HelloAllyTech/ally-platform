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
}

export enum StrategyAnswerKind {
  ANSWER = 'answer',
  NOT_SURE = 'not_sure',
  SKIP = 'skip',
}

export enum StrategyEditKind {
  EDIT = 'edit',
  COMMENT = 'comment',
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
