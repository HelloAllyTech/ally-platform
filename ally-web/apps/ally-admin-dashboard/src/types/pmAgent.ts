/**
 * PM Agent admin types, coded to the REST contract in ally-be `docs/pm-agent.md`.
 * Names are prefixed `Pm…` because `PmAgentState` and friends already belong to the debrief
 * console's idea agent (`types/debriefConsole.ts`).
 */

export type PmCardKind = "recommendation" | "question";

export type PmCardCategory =
  | "ui_ux"
  | "product"
  | "architecture"
  | "code_health"
  | "infra"
  | "cost"
  | "strategy_content";

export type PmCardStatus =
  | "draft"
  | "open"
  | "accepted_pending"
  | "queued"
  | "filed"
  | "roadmap_archived"
  | "designing"
  | "building"
  | "pr_open"
  | "merged"
  | "released"
  | "failed"
  | "needs_attention"
  | "merged_not_released"
  | "handed_off"
  | "rejected"
  | "feedback_closed"
  | "answered"
  | "skipped"
  | "expired"
  | "superseded"
  | "withdrawn";

/** Derived by the backend for the UI. */
export type PmAgentRunState =
  | "disabled"
  /** 12-30: the Product Hub agent does its work. */
  | "replaced"
  | "idle"
  | "running"
  | "queue_full"
  | "budget_exhausted"
  | "paused";

export type PmRiskLevel = "low" | "medium" | "high";
export type PmCardSize = "S" | "M";
export type PmQuestionScope = "global" | "feature" | "tenant";
export type PmRepo = "ally-be" | "ally-web" | "ally-ai" | "ally-ai-learn" | "ally-mobile";
export type PmRoadmapEffort = "s" | "m" | "l" | "xl" | "xxl";

/** The roadmap entry an accepted card is filed as, exactly as written. */
export interface PmOpportunityDraft {
  description: string;
  /** A roadmap product goal name. */
  productGoal: string;
  effort: PmRoadmapEffort;
}
export type PmReasonChip =
  | "not_priority"
  | "already_planned"
  | "wrong_idea"
  | "too_risky"
  | "other";

export interface PmRecommendationPayload {
  schemaVersion: 1;
  title: string;
  whyHeadline: string;
  change: string[];
  problem: string;
  plan: {
    steps: string[];
    files: string[];
    acceptanceCriteria: string[];
    testPlan: string[];
    defaultsChosen: string[];
  };
  size: PmCardSize;
  risk: PmRiskLevel;
  riskWhy: string;
  rollbackNote: string;
  impactMetric?: { name: string; direction: string } | null;
  alternativesDropped: string[];
  repos: PmRepo[];
  evidenceIds: string[];
  /** Absent on cards written before roadmap filing (2026-11-17); those cannot be accepted. */
  opportunity?: PmOpportunityDraft;
}

export interface PmQuestionOption {
  label: string;
  consequence: string;
  suggested?: boolean;
}

export interface PmQuestionPayload {
  schemaVersion: 1;
  title: string;
  askedBecause: string;
  usedFor: string;
  options: PmQuestionOption[];
  scope: PmQuestionScope;
}

export interface PmPullRequest {
  url: string;
  state?: string;
  ciStatus?: string;
  merged?: boolean;
  releaseState?: string;
  releaseTag?: string | null;
}

export type PmImpactVerdict = "improved" | "flat" | "worse";
export type PmImpactCheckStatus = "pending" | "measured" | "insufficient_data" | "unavailable";

export interface PmImpactCheck {
  day: 14 | 30;
  status: PmImpactCheckStatus;
  value?: number;
  readAt?: string;
  dueAt: string;
  verdict?: PmImpactVerdict;
}

/** Impact checks at +14 / +30 days after release. Absent when the card has no `metricRef`. */
export interface PmImpactSummary {
  metricName: string;
  direction: string;
  unit?: "percent" | "count" | "ms" | "usd" | "ratio";
  baseline?: number;
  checks: PmImpactCheck[];
  summary?: string;
}

/** Where an accepted card sits on the roadmap. */
export interface PmRoadmapDelivery {
  opportunityId: string;
  code: string | null;
  stage: "new" | "prioritised" | "released" | "archived" | null;
  /**
   * The stage the Roadmap shows for the idea (submitted | accepted | planning | building |
   * shipped | declined | closed). Absent on an older backend.
   */
  shownStage?: string | null;
  /** The one Roadmap stage (US-01): rough_idea … not_pursuing. Absent on an older backend. */
  ideaStage?: string | null;
  removed: boolean;
}

export interface PmDelivery {
  status: string | null;
  /** Legacy (Builder): empty for a card filed to the roadmap. */
  prs: PmPullRequest[];
  costUsd?: number | null;
  roadmap?: PmRoadmapDelivery;
  impact?: PmImpactSummary | null;
}

/** What the Roadmap idea page reads of the PM Agent card an idea came from. */
export interface PmIdeaCard {
  id: string;
  title: string;
  status: PmCardStatus;
  createdAt: string;
  impact: PmImpactSummary | null;
}

export interface PmRoadmapDuplicate {
  id: string;
  code: string | null;
  reason: string;
}

/** An item that needs a person: filing to the roadmap stopped. */
export interface PmNeedsYou {
  reason: string;
  /** Action keys the backend offers: `retry`, `file_anyway` (a duplicate stop), `dismiss`. */
  actions: string[];
  /** What the roadmap's duplicate check matched, when that is why the card stopped. */
  duplicates?: PmRoadmapDuplicate[];
}

export interface PmEvidence {
  id: string;
  label?: string;
  summary?: string;
  value?: string | number | null;
  source?: string | null;
  url?: string | null;
  capturedAt?: string | null;
}

export interface PmCardEvent {
  id?: string;
  type?: string;
  at?: string;
  actor?: string | null;
  [key: string]: unknown;
}

export interface PmCard {
  id: string;
  kind: PmCardKind;
  category: PmCardCategory;
  status: PmCardStatus;
  version: number;
  versionHash: string;
  title: string;
  payload: PmRecommendationPayload | PmQuestionPayload;
  rank: number;
  /** ISO timestamp of the oldest evidence, or an age in days. Rendered defensively. */
  evidenceFreshness?: string | number | null;
  createdAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  undoUntil?: string | null;
  needsYou?: PmNeedsYou | null;
  delivery?: PmDelivery | null;
  revisedFromCardId?: string | null;
  /** Only on a feedback response whose Revise now could not start. */
  reviseNow?: { started: false; message: string };
  /** Only on `GET /cards/:id`. */
  evidence?: PmEvidence[];
  events?: PmCardEvent[];
}

export interface PmSettings {
  enabled: boolean;
  monthlyBudgetUsd: number;
  queueCap: number;
  runHourIst: number;
  mandate: string;
  pauseAutoBuild: boolean;
  /** Ignored by the backend since 2026-11: the Slack notice was never built. */
  slackNotify?: boolean;
  /** Added in v1.1; absent on an older backend. */
  lessonsEnabled?: boolean;
  lessonsWeekday?: number;
  categoryWeights?: Record<string, number> | null;
}

export type PmSettingsPatch = Partial<PmSettings>;

/** What a run did, in plain words (the backend builds it). */
export interface PmRunFunnel {
  lanes: { lane: string; outcome: string; candidates: number; discarded: number }[];
  proposed: number;
  afterChecks: number | null;
  afterCritic: number | null;
  created: number;
  dropped: { reason: string; count: number }[];
  summary: string;
}

export interface PmRun {
  id?: string;
  status: string;
  trigger?: string;
  stopReasonText?: string | null;
  funnel?: PmRunFunnel;
  startedAt?: string | null;
  finishedAt?: string | null;
  cardsCreated?: number | null;
  costUsd?: number | null;
  error?: string | null;
  [key: string]: unknown;
}

export interface PmAgentStateResponse {
  agentState: PmAgentRunState;
  stopReason?: string | null;
  settings: PmSettings;
  budget: { monthlyBudgetUsd: number; spentUsd: number; reservedUsd: number };
  /**
   * `open`: cards waiting in the agent's feed (now only its questions). `occupied`: what counts
   * toward the cap — open and queued cards plus its ideas still awaiting review in To build.
   * Older servers send no `occupied`.
   */
  queue: { open: number; cap: number; needsYou: number; occupied?: number };
  lastRun?: PmRun | null;
  nextRunAt?: string | null;
  /** Legacy: always false since 2026-11-17 (nothing is built). */
  autoBuildPaused?: boolean;
}

export interface PmCardsResponse {
  cards: PmCard[];
}

export interface PmTrackingResponse {
  needsYou: PmCard[];
  inProgress: PmCard[];
  shipped: PmCard[];
  other: PmCard[];
}

export interface PmRunNowResponse {
  runId?: string;
  started: boolean;
  reason?: string;
  /** For cooldown and daily_limit: when Run now may be used again (ISO). */
  retryAt?: string;
}

export interface PmLessonsRunResponse {
  started: boolean;
  reason?: string;
}

export interface PmMemoryFact {
  id: string;
  value: string;
  active?: boolean;
  kind?: string;
  source?: string;
  createdAt?: string;
  [key: string]: unknown;
}

export type PmLessonStatus = "proposed" | "active" | "expired" | "removed";

export interface PmLessonEval {
  passed: boolean;
  agreementBefore: number;
  agreementAfter: number;
  sampleSize: number;
}

export interface PmLesson {
  id: string;
  text: string;
  scope: "global" | "category" | "lane";
  category?: string;
  status: PmLessonStatus;
  source: "weekly_job" | "manual";
  supportCount: number;
  supportRatio: number;
  evidenceCardIds?: string[];
  evalResult?: PmLessonEval | null;
  requiresConfirm: boolean;
  createdAt?: string;
  lastSupportedAt?: string;
  expiresAt?: string | null;
}

export interface PmMemoryResponse {
  facts: PmMemoryFact[];
  lessons?: PmLesson[];
}

export interface PmHealth {
  acceptRate7d?: number | null;
  acceptRate30d?: number | null;
  shippedRate?: number | null;
  costPerAcceptedCardUsd?: number | null;
  spendByLane?: Record<string, number> | null;
  repeatedRejectionRate?: number | null;
  impactMeasuredCount?: number | null;
  impactImprovedRate?: number | null;
  activeLessons?: number | null;
  proposedLessons?: number | null;
  lessonAgreementDelta?: number | null;
}

export interface PmDecisionInput {
  id: string;
}

export interface PmRejectInput extends PmDecisionInput {
  reason?: string;
  reasonChip?: PmReasonChip;
}

export interface PmFeedbackInput extends PmDecisionInput {
  text: string;
  chips?: string[];
  reviseNow?: boolean;
}

export interface PmAnswerInput extends PmDecisionInput {
  optionIndex?: number;
  customText?: string;
}
