/**
 * Strategy Agent admin types, coded to the HTTP contract in `docs/strategy-agent/api.md`
 * (Roadmap → Strategy). All times are ISO strings.
 */

/** `GET /v1/strategy-agent/me`: never 403, so the tab can decide what to show. */
export interface StrategyAgentMe {
  canRead: boolean;
  isOwner: boolean;
}

export type StrategyElementStatus = "unknown" | "hypothesis" | "decided";

export interface StrategySources {
  answerIds: string[];
  editIds: string[];
  evidenceIds: string[];
}

export interface StrategyElement {
  id: string;
  statement: string;
  status: StrategyElementStatus;
  /** 0–1. */
  confidence: number;
  sources: StrategySources;
}

export interface StrategySection {
  key: string;
  title: string;
  purpose: string;
  position: number;
  elements: StrategyElement[];
}

/** One line of "what changed and why" on a version. */
export interface StrategyChangeNote {
  sectionKey: string;
  summary: string;
  answerIds?: string[];
  editIds?: string[];
  evidenceIds?: string[];
}

export interface StrategyDocument {
  version: number;
  createdAt: string;
  /** 0–100 from the critic. */
  score: number | null;
  /** The rendered document. */
  markdown: string;
  sections: StrategySection[];
  changeSummary: StrategyChangeNote[];
}

export interface StrategyScorePoint {
  version: number;
  score: number | null;
  createdAt: string;
}

export type StrategyIssueSeverity = "low" | "medium" | "high";

export interface StrategyOpenIssue {
  id: string;
  criterion: string;
  severity: StrategyIssueSeverity;
  summary: string;
  elementIds: string[];
}

/** `GET /v1/strategy-agent/document`. */
export interface StrategyDocumentResponse {
  /** Null before the first version exists. */
  document: StrategyDocument | null;
  /** Oldest first, at most 30. */
  scoreTrend: StrategyScorePoint[];
  openIssues: StrategyOpenIssue[];
  /** Owner only (null for readers): the version the owner last opened. */
  ownerSeenVersion: number | null;
}

export interface StrategyVersionSummary {
  version: number;
  score: number | null;
  createdAt: string;
  changeSummary: StrategyChangeNote[];
}

/** `GET /v1/strategy-agent/evidence/:id`, scrubbed by the server. */
export interface StrategyEvidence {
  id: string;
  sourceType: string;
  sourceRef: string;
  claim: string;
  excerpt: string;
  confidence: number;
  observedAt: string;
}

export type StrategyQuestionFormat =
  | "pick_one"
  | "pick_several"
  | "rank"
  | "this_vs_that"
  | "scale"
  | "allocate"
  | "yes_no";

export interface StrategyFormatConfig {
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  maxPicks?: number;
}

export interface StrategyQuestionOption {
  id: string;
  label: string;
  consequence?: string;
  evidenceIds?: string[];
  contrarian?: boolean;
}

export interface StrategyEvidenceChip {
  id: string;
  sourceType: string;
  label: string;
}

/** One live card in the owner's feed. */
export interface StrategyQuestionView {
  id: string;
  /** 1–10. */
  slot: number;
  text: string;
  /** "Why I'm asking". */
  why: string;
  topic: string;
  affects: Array<{ sectionKey: string; title: string }>;
  /** Typed as a string too: an unknown format falls back to pick one (spec §7.3). */
  format: StrategyQuestionFormat | (string & Record<never, never>);
  formatConfig: StrategyFormatConfig | null;
  options: StrategyQuestionOption[];
  evidence: StrategyEvidenceChip[];
  /** issue | unknown | recheck | drift | comment | structure | … */
  originKind: string;
  liveAt: string | null;
}

export type StrategyBudgetLevel = "normal" | "degraded" | "exhausted";

export interface StrategyBudgetView {
  monthlyLimitUsd: number;
  spentUsd: number;
  reservedUsd: number;
  committedUsd: number;
  level: StrategyBudgetLevel;
  forecastUsd: number;
  costPerAnswerUsd: number | null;
  approximate: boolean;
  monthStart: string;
  monthEnd: string;
}

export type StrategyDiscoveryStatus = "not_started" | "running" | "done" | "failed";

/** `GET /v1/strategy-agent/state` (owner). */
export interface StrategyAgentState {
  /** The live cards, slot order, at most 10. */
  feed: StrategyQuestionView[];
  benchSize: number;
  badge: { count: number; items: Array<{ kind: "issue" | "drift"; summary: string }> };
  budget: StrategyBudgetView;
  discovery: {
    status: StrategyDiscoveryStatus;
    startedAt: string | null;
    finishedAt: string | null;
  };
  activeRun: null | { id: string; kind: string; status: string; startedAt: string | null };
  answersSinceDeepPass: number;
  answersPerDeepPass: number;
  paused: boolean;
  /** Answers saved but not yet applied (e.g. while the budget is exhausted). */
  queuedAnswers: number;
}

/** The choice on a card, shaped by its format; omitted for a free-text-only answer. */
export interface StrategyAnswerChoice {
  /** pick_one, yes_no, this_vs_that. */
  optionId?: string;
  /** pick_several. */
  optionIds?: string[];
  /** rank: every option id, most important first. */
  order?: string[];
  /** scale. */
  value?: number;
  /** allocate: sums to 100. */
  allocation?: Record<string, number>;
}

export type StrategyAnswerKind = "answer" | "not_sure" | "skip";

/** `POST /v1/strategy-agent/questions/:id/answer` body. */
export interface StrategyAnswerBody {
  kind: StrategyAnswerKind;
  choice?: StrategyAnswerChoice;
  /** "Something else", at most 2000 characters. */
  freeText?: string;
  /** 0–1 (this_vs_that "how sure"). */
  confidence?: number;
}

export interface StrategyRefreshResponse {
  queued: boolean;
  runId: string | null;
  reason?: string;
}

export type StrategyModelRole = "interpreter" | "researcher" | "writer" | "selector" | "critic";

export interface StrategyModelChoice {
  provider?: string;
  model: string;
}

export interface StrategySettings {
  monthlyBudgetUsd: number;
  models: Partial<Record<StrategyModelRole, StrategyModelChoice>>;
  answersPerDeepPass: number;
  nightlyHourIst: number;
  /** 0 = Sunday … 6 = Saturday (IST). */
  driftWeekday: number;
  digestWeekday: number;
  digestHourIst: number;
  recheckDays: number;
  paused: boolean;
  roles: Array<{ role: string; label: string; defaultTier: "fast" | "reasoning" }>;
}

/** `PATCH /v1/strategy-agent/settings`: any subset of the editable fields. */
export type StrategySettingsPatch = Partial<Omit<StrategySettings, "roles">>;

export interface StrategyRun {
  id: string;
  kind: string;
  trigger: string;
  status: string;
  spentUsd: number | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}
