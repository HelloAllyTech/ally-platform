/**
 * Roadmap v2's read model, as the P2 API contract defines it (plans/roadmap-builder-merge §5.2).
 * Every route lives under `/v1/roadmap`.
 *
 * Status parts and "why here" arrive as data; the frontend writes every word, so every surface
 * says the same thing in the same copy (§4.9).
 */

export type RoadmapRole = "none" | "viewer" | "idea" | "builder" | "owner";

export type RoadmapShownStage =
  | "draft"
  | "submitted"
  | "accepted"
  | "planning"
  | "building"
  | "shipped"
  | "declined"
  | "closed";

/** The older five-value stage. Still sent for the previous bundle; read `ideaStage` instead. */
export type RoadmapSimpleStage = "draft" | "backlog" | "being_built" | "shipped" | "declined";

/**
 * The one stage every surface shows (US-01): Rough idea, Drafted, Planning, Planned, Building,
 * Released, Not pursuing. The server derives it; `shownStage` and `statusParts` keep the detail.
 */
export type RoadmapIdeaStage =
  | "rough_idea"
  | "drafted"
  | "planning"
  | "planned"
  | "building"
  | "released"
  | "not_pursuing"
  | "archived";

/**
 * A request to move who holds a card (its builder) or a draft (its author) to someone else. A
 * hand-over is accepted by the person it goes to; a claim by the current holder. A claim on a card
 * with no builder applies at once (`recipient` null, status accepted).
 */
export interface RoadmapTransfer {
  id: string;
  subject: "card" | "draft";
  code: string;
  title: string;
  kind: "handover" | "claim";
  from: { id: number; name: string } | null;
  to: { id: number; name: string };
  requestedBy: { id: number; name: string };
  recipient: { id: number; name: string } | null;
  status: "pending" | "accepted" | "declined" | "cancelled" | "superseded";
  createdAt: string;
  decidedAt: string | null;
}

export type RoadmapWatchLevel = "all" | "milestones" | "none";

export type RoadmapRelation = "author" | "lead" | "owner" | "builder" | "idea";

export interface RoadmapPersonRef {
  id: number;
  name: string;
  role: RoadmapRole;
  relation?: RoadmapRelation;
  /** P4: ideas this person filed that are Released (the chip's hover). */
  ideasShipped?: number;
}

export type RoadmapCapability =
  | "vote"
  /** US-16: take back votes on a declined or closed idea (shown to someone holding votes on it). */
  | "withdrawVote"
  /** US-15: an Owner reopens a declined idea, back to the review state it was declined from. */
  | "reopen"
  | "comment"
  | "answer"
  /** P0 returns it; the contract's list omits it. Absent: follow `answer` (Viewers have neither). */
  | "watch"
  | "submit"
  | "review"
  | "pickLead"
  | "startPlanning"
  /** Continue a started plan interview nobody holds (an Owner, or the idea's author). */
  | "takePlanning"
  /** The holder hands the plan interview back, before or part-way through. */
  | "releasePlanning"
  /** The author, before starting, asks the Owners to run the interview. */
  | "askOwnerToPlan"
  | "settleAnswer"
  | "approveDesign"
  | "startBuild"
  | "merge"
  | "release"
  | "raiseCeiling"
  | "close"
  | "configure"
  | "star"
  | "pinView"
  | "exportBrief"
  | "editTitle"
  | "editGoal"
  | "editSummary"
  | "editLead"
  | "editMonth"
  | "editSize"
  /** Lifecycle 2026-11-18: an Owner declines at any point before Released. */
  | "decline"
  /** An Owner closes the plan; only then can a builder be assigned. */
  | "closePlan"
  /** An Owner reopens a closed plan while no builder is assigned. */
  | "reopenPlan"
  /** The assigned builder (or an Owner) says how it is built. */
  | "setBuildMode"
  /** The assigned builder (or an Owner) marks it Released. Nothing else does. */
  | "markReleased"
  /**
   * Audit 2026-11-19: an Owner (or the assigned builder) works the plan from the idea page while it
   * is being planned: messages the plan agent, edits the PRD, dismisses findings, drafts the design.
   */
  | "workPlan"
  /** US-27: edit the PRD and draft the design in place (an Owner, or the assigned builder). */
  | "editPrd"
  /** US-27: an Owner takes over a plan interview someone else holds. */
  | "takeOverPlanning"
  /** US-29: an Owner takes the builder off the idea, any time before Released. */
  | "unassignLead"
  /** US-35: link a pull request by hand, or unlink one that isn't the idea's work. */
  | "linkPr"
  /** US-39: record what was observed for a released idea's manual success measure. */
  | "recordOutcome";

/** How the assigned builder builds it. */
export type RoadmapBuildMode = "builder_agent" | "outside";

/** What the caller may do. Partial because the server may add keys; a missing key means no. */
export type RoadmapCan = Partial<Record<RoadmapCapability, boolean>>;

/** ci state of one open pull request inside the status line. */
export type RoadmapCiState = "pending" | "passing" | "failing" | "unknown";

/**
 * The status line under the tracker, as `deriveItemStage` returns it (ally-be
 * product-planning/util/plan-stage.util.ts). Typed as the known union with a loose fallback: the
 * contract types it `Record<string, unknown>`, so the frontend reads it defensively.
 */
export type RoadmapStatusParts =
  | { stage: "draft"; checksMet: number; checksTotal: number }
  | { stage: "submitted"; since: string | null; votes: number }
  | { stage: "accepted"; leadUserId: number | null; needsLead: boolean; votes: number }
  | {
      stage: "planning";
      step: "prd" | "design" | "ready";
      leadUserId: number | null;
      prdPercent: number | null;
      openQuestions: number;
      designAwaitingApproval: boolean;
      /** P4: the brief went to Claude Code and no PR exists yet ("Brief sent … waiting for a PR"). */
      externalBuild?: { byUserId: number; at: string } | null;
      /** The Owner closed the plan: it waits for a builder. */
      planClosed?: { byUserId: number; at: string } | null;
      buildMode?: RoadmapBuildMode | null;
    }
  | {
      stage: "building";
      where: "here" | "claude_code";
      buildMode?: RoadmapBuildMode | null;
      leadUserId: number | null;
      externalBuild: { byUserId: number; at: string } | null;
      repos: string[];
      openPrs: { number: number; ci: RoadmapCiState }[];
      mergedPrs: number;
      waitingForPr: boolean;
      releasing: boolean;
      heldReason: string | null;
      /** All its work is live in production; the builder still has to mark it Released. */
      workLive?: boolean;
    }
  | {
      stage: "shipped";
      step: "launching" | "measuring" | "learned" | null;
      liveSince: string | null;
      outcomeReviewAt: string | null;
      outcome: { hitTarget: boolean | null } | null;
    }
  | { stage: "declined"; byUserId: number | null; at: string | null }
  | {
      stage: "closed";
      reason: "not_pursuing" | "archived";
      byUserId: number | null;
      at: string | null;
    };

export type RoadmapDecisionKind =
  | "approveDesign"
  | "merge"
  | "release"
  | "budget"
  | "settleAnswer"
  | "startBuild"
  /** A stopped build, or a PR handed to a person. */
  | "unblock"
  /** US-38: its work is live in production; the builder marks it Released. */
  | "markReleased"
  /** US-40: accepted, and nobody has started the plan (an Owner starts it). */
  | "startPlanning"
  /** US-40: the plan interview stopped with nobody holding it (an Owner carries on). */
  | "continuePlanning"
  /** US-40: Plan is ready, and nobody builds it yet (an Owner picks a builder). */
  | "pickBuilder"
  /** US-40: you are its builder and the work has not started. */
  | "startWork"
  /** US-40: Released, and an outcome check is due. */
  | "recordOutcome";

/** US-40: something you were told that waits on you, on an idea. */
export type RoadmapWhyHereAlert = "workStopped" | "reopened" | "planTakenOver" | "agentStopped";

/** What moved on an idea you follow, when an unread notice says. */
export type RoadmapProgressNotice = "accepted" | "planReady" | "planClosed" | "comment";

/** Why a row is in a view. The frontend renders the copy. */
export type RoadmapWhyHere =
  | {
      kind: "agentQuestion";
      phase: "idea" | "plan";
      questionPreview: string;
      since?: string;
      /** The agent addressed it to the idea's author. */
      forAuthor?: boolean;
    }
  | { kind: "mention"; by: RoadmapPersonRef; since?: string }
  /** A notice that waits on you: the plan is ready to read, or someone answered your question. */
  | {
      kind: "notice";
      notice: "planReady" | "questionAnswered" | "planOffered" | "planHandedOver";
      since: string;
      by?: RoadmapPersonRef;
    }
  | { kind: "decision"; decision: RoadmapDecisionKind; since?: string }
  | { kind: "alert"; alert: RoadmapWhyHereAlert; since?: string; by?: RoadmapPersonRef }
  | { kind: "awaitingReview"; since: string }
  | { kind: "needsLead"; since: string }
  | { kind: "reassign"; idleDays: number }
  | { kind: "progress"; notice?: RoadmapProgressNotice }
  | { kind: "shipped"; at: string };

export interface RoadmapItemRow {
  /** The opportunity uuid: what the existing vote endpoint (unchanged, D17) takes. */
  id: string;
  code: string;
  title: string;
  shownStage: RoadmapShownStage;
  /** The older five-value stage; rows, filters and the stepper read `ideaStage`. */
  stage: RoadmapSimpleStage;
  /** The one stage shown (US-01). Older servers omit it; `ideaStageOf` derives it then. */
  ideaStage?: RoadmapIdeaStage;
  /**
   * The stage someone set by hand from the card, already applied to `ideaStage`; null (or absent,
   * from an older server) is Auto — the stage worked out from what happened.
   */
  stageOverride?: RoadmapIdeaStage | null;
  /** The stage worked out from what happened, before any hand-set stage (absent on older servers). */
  autoIdeaStage?: RoadmapIdeaStage;
  /** Who holds the plan interview now; leads the idea until a builder (`lead`) is assigned. */
  planningBy?: RoadmapPersonRef;
  /** The composite ranking score that orders the queue, whole number; null when unranked. */
  score?: number | null;
  /** When the idea was first created (ISO). */
  createdAt?: string;
  /** A hand-over or claim of this card's builder waiting for its recipient to accept. */
  pendingTransfer?: RoadmapTransfer;
  statusParts: RoadmapStatusParts | Record<string, unknown>;
  author: RoadmapPersonRef;
  /** Where the idea came from: staff, consumer, pm_agent, debrief or migrated_builder_session. */
  source?: string;
  /** For a PM Agent idea: the admin who accepted its card. Not its author. */
  acceptedBy?: RoadmapPersonRef;
  lead?: RoadmapPersonRef;
  votes: number;
  /** Position in the composite-score queue (1 = first); null when the idea is not ranked. */
  queueRank?: number | null;
  votedByMe: boolean;
  starred: boolean;
  starredBy?: RoadmapPersonRef;
  unread: boolean;
  whyHere?: RoadmapWhyHere;
  goal?: { id: string; name: string };
  /** YYYY-MM the Owner planned it for; null when unscheduled. */
  plannedMonth?: string | null;
  /** The Owner's size, S to XXL (lowercase on the wire); null when not sized. */
  size?: RoadmapItemSize | null;
  /** When it went live (ISO), only once Released. */
  releasedAt?: string | null;
  updatedAt: string;
  stageSince: string;
}

export type RoadmapDesignState = "none" | "draft" | "awaitingApproval" | "approved";

export interface RoadmapItemRun {
  id: string;
  phase: string;
  state: string;
  costUsd: number;
}

export interface RoadmapItemPr {
  repo: string;
  number: number;
  url: string;
  state: "open" | "merged" | "closed" | string;
  ci?: "pending" | "passing" | "failing";
}

export interface RoadmapItemRelease {
  service: string;
  state: "pending" | "live" | "failed";
  tag?: string;
  releasedAt?: string;
  repo?: string;
  prNumber?: number;
}

export interface RoadmapItemSummary {
  problem?: string;
  who?: string;
  outcome?: string;
  whyRanks?: unknown;
  images?: string[];
}

export interface RoadmapItemDetail extends RoadmapItemRow {
  summary: RoadmapItemSummary;
  /** Who holds the plan interview now (one at a time); absent when nobody does. */
  planHolder?: { id: number; name: string; as: "owner" | "author" };
  /** The plan / builder session; its transcript comes from the existing builder endpoints. */
  sessionId?: string;
  prd?: { readinessPct: number; versionNumber: number };
  design?: { state: RoadmapDesignState };
  runs: RoadmapItemRun[];
  prs: RoadmapItemPr[];
  /** P1's `item_releases`. Empty (or absent) where P1 isn't deployed. */
  releases: RoadmapItemRelease[];
  outcome?: {
    review?: unknown;
    /** US-39: the outcome review waiting for someone to record what they observed. */
    due?: { dueDate: string; metric: string | null };
  };
  /** Absent for Viewers (D2) and for an idea with no session. */
  spend?: { spentUsd: number; ceilingUsd: number };
  people: RoadmapPersonRef[];
  can: RoadmapCan;
  watchLevel: RoadmapWatchLevel;
  reviewState?: "pending" | "accepted" | "declined";
  /** An Owner submitted it without the idea agent's check, so its checks were never graded. */
  notAgentChecked?: boolean;
  /** Present ONLY for the author and Owners. */
  declineReason?: string;
  /** Where it started: who, when, by voice or typing, and the rough idea as written. */
  origin?: RoadmapItemOrigin;
  /** Every milestone since, oldest first. Absent from an older server. */
  timeline?: RoadmapTimelineEntry[];
}

export interface RoadmapItemOrigin {
  startedAt: string;
  startedBy: RoadmapPersonRef | null;
  captureMode: "typed" | "voice" | null;
  roughIdea: string | null;
}

export type RoadmapTimelineKind =
  | "submitted"
  | "reviewed"
  | "planning_started"
  | "plan_claimed"
  | "plan_released"
  | "plan_closed"
  | "plan_reopened"
  | "lead_assigned"
  | "lead_handed_back"
  | "design_approved"
  | "build_sent"
  | "external_build"
  | "build_mode_set"
  | "release_live"
  | "marked_released"
  | "closed"
  | "reopened"
  | "item_edited"
  | "answer_settled";

export interface RoadmapTimelineEntry {
  at: string;
  kind: RoadmapTimelineKind;
  actor: RoadmapPersonRef | null;
  detail?: Record<string, unknown>;
}

export interface RoadmapMeRole {
  role: RoadmapRole;
  can: Partial<Record<"configure" | "review" | "pinView" | "submit", boolean>>;
}

export type RoadmapQueueView = "for-you" | "leading" | "to-triage" | "all";

export type RoadmapQueueSort =
  | "rank"
  | "waiting"
  | "newest"
  | "votes"
  | "activity"
  | "stageAge"
  | "stageNewest";

/** The query params of `GET /v1/roadmap/items`. Every value is a string, as it travels. */
export interface RoadmapItemsQuery {
  view: RoadmapQueueView;
  q?: string;
  stage?: string;
  review?: string;
  goal?: string;
  author?: string;
  lead?: string;
  service?: string;
  source?: string;
  starred?: "1";
  openQuestion?: "1";
  votedByMe?: "1";
  ledByMe?: "1";
  wroteByMe?: "1";
  needsYou?: "1";
  month?: string;
  sort?: RoadmapQueueSort;
  cursor?: string;
  limit?: string;
}

export interface RoadmapForYouSections {
  needsYou: RoadmapItemRow[];
  yourIdeas: RoadmapItemRow[];
  watching: RoadmapItemRow[];
  recentlyShipped: RoadmapItemRow[];
}

export interface RoadmapTriageSections {
  awaitingReview: RoadmapItemRow[];
  needsLead: RoadmapItemRow[];
  reassign: RoadmapItemRow[];
}

export type RoadmapItemsResponse =
  | { sections: RoadmapForYouSections | RoadmapTriageSections | Record<string, RoadmapItemRow[]> }
  | { rows: RoadmapItemRow[]; nextCursor?: string; total: number };

export interface RoadmapSearchResponse {
  items: RoadmapItemRow[];
  recent: RoadmapItemRow[];
}

/** An idea's rough size, as the Owner sets it. */
export type RoadmapItemSize = "s" | "m" | "l" | "xl" | "xxl";
export const ROADMAP_ITEM_SIZES: RoadmapItemSize[] = ["s", "m", "l", "xl", "xxl"];

export interface RoadmapItemPatch {
  title?: string;
  goalId?: string;
  /** Only the problem is editable; who and outcome come from the copilot's brief. */
  summary?: { problem?: string };
  leadUserId?: number;
  plannedMonth?: string | null;
  size?: RoadmapItemSize | null;
}

export interface RoadmapStarResponse {
  starred: boolean;
  starredBy?: RoadmapPersonRef;
}

/** Socket payloads on the existing roadmap namespace. */
export interface RoadmapItemChangedEvent {
  code: string;
  fields: string[];
  actorId?: number;
}

export interface RoadmapWatchResponse {
  itemId: string;
  level: RoadmapWatchLevel;
}

export interface RoadmapPresenceEvent {
  code: string;
  userId: number;
  name: string;
  kind: "viewing" | "typing";
  questionId?: string;
  at?: string;
}

/** Agent work that waits on a person and is not an idea yet (US-40). */
export type RoadmapNeedsYouAgentKey =
  | "suggestedDrafts"
  | "pmCardStuck"
  | "lessonsProposed"
  | "debriefHandoff"
  | "debriefHandoffFailed";

export interface RoadmapNeedsYouAgentEntry {
  key: RoadmapNeedsYouAgentKey;
  count: number;
  since: string | null;
  /** The unread notices this line stands for, marked read when it is opened. */
  noticeIds?: string[];
}

/** `GET /v1/roadmap/notifications?view=needs-you`: the badge and the Needs-you view (US-40). */
export interface RoadmapNeedsYouSummary {
  /** One per idea plus one per agent line. */
  count: number;
  items: RoadmapItemRow[];
  agents: RoadmapNeedsYouAgentEntry[];
  /** Unread notice groups. */
  unread: number;
}
