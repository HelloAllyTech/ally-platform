/** Bug Hunter v2 reports and verdicts (ally-be `bug-hunter-approvals`). */
export type BugHunterV2Diagnosis = "correct" | "wrong" | "not_a_bug";
export type BugHunterV2FixVerdict = "worked" | "needed_edits" | "wrong" | "none";

export interface BugHunterV2ReportItem {
  id: number;
  createdAt: string;
  app: string;
  source: string;
  status: "suggested_fix" | "escalated" | string;
  title: string;
  severity: string | null;
  confidence: string | null;
  riskLevel: string | null;
  verdict: {
    diagnosis: BugHunterV2Diagnosis;
    fix: BugHunterV2FixVerdict;
    decidedAt: string;
  } | null;
}

export interface BugHunterV2Verdict {
  id: number;
  diagnosis: BugHunterV2Diagnosis;
  fix: BugHunterV2FixVerdict;
  reason: string;
  decidedBy: string;
  source: string;
  decidedAt: string;
  active: boolean;
  supersededAt: string | null;
}

export interface BugHunterV2ReportDetail extends Omit<BugHunterV2ReportItem, "verdict"> {
  runId: string | null;
  /** False for a run Bug Hunter closed itself (no bug, duplicate): read-only, no verdict. */
  judgeable?: boolean;
  /** That run's own "No bug" reasoning, when it wrote one. */
  noBugReason?: string | null;
  stopReason: string | null;
  rootCause: string | null;
  finding: {
    title?: string;
    category?: string;
    severity?: string;
    hypothesis?: string;
    evidence?: string[];
    suspected_files?: string[];
    files?: string[];
  } | null;
  repro: {
    test_path?: string;
    test_name?: string;
    source?: string | null;
    failure_excerpt?: string;
  } | null;
  patchDiff: string | null;
  review: {
    verdict?: string;
    notes?: string[];
    counterexamples?: { name: string; claim: string; status: string; dispute_reason?: string }[];
    disputed?: boolean;
  } | null;
  verdicts: BugHunterV2Verdict[];
  /** The AI reviewer's judgement (bug-hunter `judge`); null when it has none. */
  aiDraft?: BugHunterV2AiDraft | null;
}

/**
 * pending: waiting for a person (pre-fills the form) · applied: already the active
 * verdict (a confident "correct" with no patch) · used: a person has since decided.
 */
export interface BugHunterV2AiDraft {
  id: number;
  diagnosis: BugHunterV2Diagnosis;
  fix: BugHunterV2FixVerdict;
  confidence: "high" | "medium" | "low";
  reason: string;
  checked: string[];
  heldBecause: string | null;
  model: string;
  status: "pending" | "applied" | "used";
  createdAt: string;
}

export interface BugHunterV2VerdictInput {
  id: number;
  diagnosis: BugHunterV2Diagnosis;
  fix: BugHunterV2FixVerdict;
  reason: string;
}

/** One bug's outcome, by its status now (see ally-be `bug-hunter-metrics.service.ts`). */
export type BugHunterV2Outcome =
  | "fixMerged"
  | "closedByBugHunter"
  | "closedAfterReview"
  | "waitingOnPerson"
  | "stillOpen";

type BugHunterV2OutcomeCounts = Record<BugHunterV2Outcome, number>;

/** `GET /v1/bug-hunter-approvals/metrics`: Analytics → Bug Agent. All-time, v2 only. */
export interface BugHunterV2Metrics {
  computedAt: string;
  since: string | null;
  totals: BugHunterV2OutcomeCounts & { checked: number };
  prs: {
    opened: number;
    merged: number;
    closedUnmerged: number;
    open: number;
    openedByBugHunter: number;
    openedOnRequest: number;
  };
  weeks: (BugHunterV2OutcomeCounts & {
    week: string;
    checked: number;
    prsOpened: number;
    costUsd: number;
  })[];
  sources: (BugHunterV2OutcomeCounts & { source: string; checked: number })[];
  verdicts: {
    judged: number;
    diagnosis: { correct: number; wrong: number; notABug: number };
    fix: { worked: number; neededEdits: number; wrong: number; none: number };
  };
  staffReports: {
    count: number;
    medianStartSeconds: number | null;
    medianResultMinutes: number | null;
    items: {
      id: number;
      outcome: BugHunterV2Outcome;
      startSeconds: number | null;
      resultMinutes: number | null;
      prNumber: number | null;
    }[];
  };
  needsYou: {
    count: number;
    oldestDays: number | null;
    buckets: { underOneDay: number; oneToThree: number; threeToSeven: number; overSeven: number };
  };
  cost: { totalUsd: number; runs: number; perRunUsd: number | null; perFixUsd: number | null };
  /** The AI reviewer: verdicts it applied, and its drafts waiting for a person. */
  ai?: { applied: number; draftsWaiting: number };
}
