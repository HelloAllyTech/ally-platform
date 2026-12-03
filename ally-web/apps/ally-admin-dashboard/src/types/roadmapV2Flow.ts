/**
 * Roadmap v2's write side for New idea, drafts, review and the one attributed session (P3 / P3b),
 * as plans/roadmap-v2-build/P2-contract.md "P3 routes" defines it. The read model's shapes live beside this in `roadmapV2.ts`.
 *
 * Kept in its own file (not re-exported from the types barrel) so it merges cleanly beside the
 * parallel P4 work; import it by path.
 */
import type { RoadmapOpportunityBrief } from "./productRoadmap";
import type {
  RoadmapItemDetail,
  RoadmapItemRow,
  RoadmapPersonRef,
  RoadmapShownStage,
} from "./roadmapV2";

/** The filing gate's eight criteria, in the order the draft page lists them. */
export type RoadmapCheckId =
  | "who_it_affects"
  | "pain_or_gain"
  | "clear_why"
  | "goal_before_solution"
  | "outcome"
  | "strategic_fit"
  | "success_signal"
  | "scope_boundary";

export const ROADMAP_CHECK_ORDER: RoadmapCheckId[] = [
  "who_it_affects",
  "pain_or_gain",
  "clear_why",
  "goal_before_solution",
  "outcome",
  "strategic_fit",
  "success_signal",
  "scope_boundary",
];

/** One scored dimension of the idea's quality, graded 0..scaleMax by the idea agent. */
export interface RoadmapQualityDimension {
  id: string;
  label: string;
  score: number;
  weight: number;
  /** The lowest score this dimension may have for the idea to pass. */
  floor: number;
  note: string;
}

/** The quality bar: a 0-100 score the idea must reach, on top of every check being met. */
export interface RoadmapDraftQuality {
  score: number;
  passScore: number;
  passed: boolean;
  scaleMax: number;
  /** The dimension id most worth strengthening, or null. */
  weakest: string | null;
  dimensions: RoadmapQualityDimension[];
}

/** One idea of a split: the interview's proposal for an idea too big (or too mixed) to file whole. */
export interface RoadmapDraftSlice {
  title: string | null;
  description: string;
  effort: "s" | "m" | "l";
  productGoal: string | null;
}

/** A sibling draft created by "Split into N ideas". */
export interface RoadmapDraftSplitChild {
  code: string;
  title: string;
}

export interface RoadmapCheckEvidence {
  /** The words that met the check, verbatim. */
  quote: string;
  /** Where to highlight it: the idea text, or one of the author's answers. */
  from: "text" | "answer";
  messageId?: string;
}

export interface RoadmapDraftCheck {
  id: RoadmapCheckId;
  /** From the server, so the page never holds its own copy of the gate. */
  label: string;
  hint: string;
  met: boolean;
  source: "agent" | "self" | null;
  evidence: RoadmapCheckEvidence | null;
  note: string | null;
  /** "Not quite" was pressed; true until the agent's next turn. */
  reopened: boolean;
}

export interface RoadmapDraftMessage {
  id: string;
  seq: number;
  from: "author" | "agent";
  text: string;
  at: string;
  idempotencyKey?: string;
  /** The agent's "I have enough" line at the $1 idea cap. */
  wrapUp?: boolean;
}

export interface RoadmapGoalRef {
  id: string;
  name: string;
}

/** Who can put a missing item right (US-02, US-07). */
export type RoadmapReadinessWho =
  | "author"
  | "idea_agent"
  | "owner"
  | "builder"
  | "system"
  /** A plan's items: the plan agent, or whoever works the plan. */
  | "agent"
  | "planner";

export interface RoadmapReadinessItem {
  id: string;
  label: string;
  met: boolean;
  who: RoadmapReadinessWho;
  /** Where on the page the fix lives: text, checks, quality, size, goal. */
  where: string | null;
  fix: string | null;
}

/**
 * The server's one answer to "what is still missing" (US-02). For a draft: the checks panel, the
 * Submit button, the phone bar and My drafts. For a plan: the plan panel, the PRD tab's verdict,
 * the Design tab's "PRD ready" and the Plan is ready dialog.
 */
export interface RoadmapReadiness {
  subject: "draft" | "plan";
  ready: boolean;
  metCount: number;
  total: number;
  items: RoadmapReadinessItem[];
  blocker: { code: string; message: string; who: RoadmapReadinessWho; where: string | null } | null;
  /** A sentence fit for a button's reason, a phone bar or a list row. */
  summary: string;
}

export interface RoadmapReadinessSummary {
  ready: boolean;
  metCount: number;
  total: number;
  summary: string;
  blockerCode: string | null;
}

/** What Submit will file: the title and the text under each choice (US-08). */
export interface RoadmapDraftFiling {
  title: string;
  titleFrom: "agent" | "first_line";
  summary: { mine: string; agent: string | null };
}

export interface RoadmapDraftDetail {
  code: string;
  sessionId: string;
  /** Who is writing it; only they may change it (claim authorship to take over). */
  author?: { id: number; name: string };
  /** false: someone else's draft, read-only until you claim it. Older servers omit it. */
  mine?: boolean;
  /** A hand-over or claim of this draft's authorship waiting to be accepted. */
  pendingTransfer?: import("./roadmapV2").RoadmapTransfer;
  shownStage: "draft";
  statusParts: { stage: "draft"; checksMet: number; checksTotal: number };
  /** The whole idea; the title is its first line. */
  text: string;
  title: string;
  goal: RoadmapGoalRef | null;
  suggestedGoal: RoadmapGoalRef | null;
  checks: RoadmapDraftCheck[];
  checksMet: number;
  checksTotal: number;
  canSubmit: boolean;
  /** One answer for the panel, the button, the phone bar and My drafts. Older servers omit it. */
  readiness?: RoadmapReadiness;
  /** How the idea agent is doing for this draft; the author sees a status, not a silent failure. */
  agent?: { unavailable: boolean; failures: number; message: string | null };
  /** Owner only: file the draft as it stands, flagged "not agent-checked". */
  submitWithoutAgentCheck?: { allowed: boolean };
  /** The title and summary Submit will file, shown before Submit. */
  filing?: RoadmapDraftFiling;
  selfChecked: boolean;
  checkedAt: string | null;
  conversation: RoadmapDraftMessage[];
  /** Bumps on every save; sent back as baseVersion. */
  version: number;
  savedAt: string;
  createdAt: string;
  archivedAt: string | null;
  spend: {
    spentUsd: number;
    ideaCapUsd: number;
    wrapUp: boolean;
    /** The closing turn already ran: the interview is done until an Owner raises the allowance. */
    closed?: boolean;
    /** An Owner can raise the allowance from this draft, up to this many dollars; null otherwise. */
    canRaiseTo?: number | null;
  };
  /** The one character limit for the idea's text; Submit files against the same one. Older servers omit it. */
  textMax?: number;
  /** The idea agent's statement and a short title, for "What will be submitted"; null until it has drafted one. */
  proposal?: RoadmapDraftProposal | null;
  /** The idea agent's research brief, for "What the idea agent found"; null until its first turn. */
  brief?: RoadmapOpportunityBrief | null;
  /** The quality score and its dimensions; null until the idea agent's first turn. Older servers omit it. */
  quality?: RoadmapDraftQuality | null;
  /** The interview's proposed split; empty when the idea files as one. */
  slices?: RoadmapDraftSlice[];
  /** Drafts already created from this one by a split; empty when not split. */
  splitInto?: RoadmapDraftSplitChild[];
  /** The draft this one was split from, or null. */
  splitFrom?: string | null;
}

/**
 * The one character limit for an idea's text on the Roadmap v2 pages: the capture box, a draft
 * and what Submit files. Mirrors ally-be's ROADMAP_LIMITS.DESCRIPTION_MAX; a draft also carries
 * the server's own value as `textMax`, which wins where it is known.
 */
export const ROADMAP_IDEA_TEXT_MAX = 1000;

export interface RoadmapDraftProposal {
  title: string;
  statement: string;
}

/** What Submit files: the author's own words ("mine", what leaving it out means) or the agent's, as edited. */
/** What the summary says (audit rec. 6); the title is sent on its own (#342). */
export interface RoadmapSubmitChoice {
  use: "mine" | "agent";
  statement?: string;
}

export interface RoadmapDraftRow {
  code: string;
  title: string;
  checksMet: number;
  checksTotal: number;
  updatedAt: string;
  archivedAt: string | null;
  /** The same readiness as the draft page, compact. Older servers omit it. */
  readiness?: RoadmapReadinessSummary;
  /** Nothing written yet: a draft started with Start new draft. Older servers omit it. */
  blank?: boolean;
  /** Drafts are shared: who is writing it, and whether that is you. Older servers omit both. */
  author?: { id: number; name: string };
  mine?: boolean;
  /** A hand-over or claim of this draft's authorship waiting to be accepted. */
  pendingTransfer?: import("./roadmapV2").RoadmapTransfer;
}

export interface RoadmapSimilarIdea {
  code: string;
  title: string;
  shownStage: RoadmapShownStage;
  votes: number;
  reason: string;
}

export interface RoadmapDraftCreate {
  /** The idea so far. Left out only with `blank`. */
  text?: string;
  /** Start an empty draft: its card and code exist at once and the words come after. */
  blank?: boolean;
  goalId?: string | null;
  captureMode?: "typed" | "voice";
}

export interface RoadmapDraftPatch {
  text?: string;
  goalId?: string | null;
  baseVersion?: number;
}

export interface RoadmapDraftPatchResult {
  code: string;
  title: string;
  version: number;
  savedAt: string;
  checksMet: number;
  checksTotal: number;
  /** Worked out again after the edit. Older servers omit it. */
  readiness?: RoadmapReadiness;
}

export interface RoadmapSubmitResult {
  item: RoadmapItemDetail;
  /** This person's first ever submitted idea: show the first-submit note (§4.14). */
  firstSubmit: boolean;
}

export interface RoadmapAddToResult {
  target: { code: string };
  voted: boolean;
  commentId: string;
}

export interface RoadmapDictationResult {
  text: string;
  durationMs: number;
}

// ── review, lead ────────────────────────────────────────────────────────────────────────────────

export type RoadmapReviewDecision = "accept" | "decline" | "reopen";

export interface RoadmapReviewRequest {
  decision: RoadmapReviewDecision;
  leadUserId?: number;
  reason?: string;
}

export interface RoadmapBatchReviewItem extends RoadmapReviewRequest {
  code: string;
}

export interface RoadmapReviewResult {
  item: RoadmapItemDetail;
  undoToken: string;
}

export interface RoadmapBatchReviewResult {
  items: RoadmapItemRow[];
  undoToken: string;
}

export type RoadmapLeadRequest =
  | { action: "assign"; leadUserId: number }
  | { action: "handBack"; note?: string };

export interface RoadmapLeadCandidate {
  user: RoadmapPersonRef;
  leading: number;
  limit: number;
  freeSlots: number;
  appsTouched: string[];
  matchingIdeas: number;
  score: number;
}

export interface RoadmapLeadSuggestions {
  suggestedUserId: number | null;
  candidates: RoadmapLeadCandidate[];
}

// ── P3b: one attributed session ─────────────────────────────────────────────────────────────────

export interface RoadmapConversationPost {
  id: string;
  seq: number;
  kind: "answer" | "comment" | "settled";
  questionId?: string;
  text: string;
  optionIds?: string[];
  by: RoadmapPersonRef;
  mentions?: RoadmapPersonRef[];
  /** settled: the answer chosen. */
  chosenPostId?: string;
  at: string;
  idempotencyKey: string;
}

export interface RoadmapQuestionAnswers {
  questionId: string;
  prompt: string;
  options?: { id: string; label: string }[];
  /** Each person's latest answer, oldest first. */
  answers: RoadmapConversationPost[];
  /** Two or more people, different answers, not yet settled. */
  conflict: boolean;
  /** The lead; the author before a lead exists. */
  settler: RoadmapPersonRef | null;
  chosenPostId: string | null;
  settledBy: RoadmapPersonRef | null;
  /** Already handed to the agent. */
  batched: boolean;
}

export interface RoadmapSessionAnswers {
  questions: RoadmapQuestionAnswers[];
  comments: RoadmapConversationPost[];
}

export interface RoadmapAnswerRequest {
  sessionId: string;
  questionId: string;
  text?: string;
  optionIds?: string[];
  idempotencyKey: string;
}

export interface RoadmapCommentRequest {
  sessionId: string;
  text: string;
  mentionUserIds?: number[];
  idempotencyKey: string;
}

/** The error body most of these routes send: a code the UI branches on, and a sentence. */
export interface RoadmapFlowError {
  status?: number;
  data?: {
    code?: string;
    message?: string;
    missing?: RoadmapCheckId[];
    failures?: number | { code: string; message: string }[];
    current?: RoadmapDraftDetail;
    codes?: string[];
    /** `quality_below_bar`: where the idea scored, the bar, and the dimension id to strengthen. */
    score?: number;
    passScore?: number;
    weakest?: string | null;
  };
}
