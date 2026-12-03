import type {
  ItemStatusParts,
  IdeaStage,
  ShownStage,
  SimpleStage,
} from 'src/product-planning/util/plan-stage.util';
import type {
  RoadmapCapabilities,
  RoadmapEditCapabilities,
  RoadmapRole,
} from 'src/product-planning/util/roadmap-role.util';
import type { RoadmapWatchLevel } from 'src/product-planning/enum/product-planning.enum';
import type { RoadmapOpportunityEffort } from '../enum/roadmap-opportunity.enum';
import type { TransferView } from '../transfer/roadmap-transfer.types';

/**
 * The Roadmap v2 read model's wire shapes (plans/roadmap-v2-build/P2-contract.md,
 * the frontend's source of truth). Data, never copy: the frontend words it.
 */

export type ItemRelation = 'author' | 'lead' | 'owner' | 'builder' | 'idea';

export interface PersonRef {
  id: number;
  name: string;
  role: RoadmapRole;
  relation?: ItemRelation;
  /**
   * Ideas this person filed that are Released (§4.14, "ideas shipped: 3" on
   * a chip). Positive only: nothing anywhere counts declined ideas.
   */
  ideasShipped?: number;
}

export type ItemCan = RoadmapCapabilities & RoadmapEditCapabilities;

export type WhyHereDecision =
  | 'approveDesign'
  | 'merge'
  | 'release'
  | 'budget'
  | 'settleAnswer'
  | 'startBuild'
  | 'unblock'
  /** US-38: its work is live in production; the builder marks it Released. */
  | 'markReleased'
  /** US-40: accepted, and nobody has started the plan. The Owner starts it (or the author may). */
  | 'startPlanning'
  /** US-40: the plan interview stopped with nobody holding it (handed back or idle). An Owner carries on. */
  | 'continuePlanning'
  /** US-40: Plan is ready, and nobody builds it yet. An Owner picks a builder. */
  | 'pickBuilder'
  /** US-40: you are its builder and the work has not started. */
  | 'startWork'
  /** US-40: Released, and an outcome check is due. Its builder (an Owner while nobody is) records it. */
  | 'recordOutcome';

/**
 * US-40: something you were told that waits on you, on an idea. A kind of its own (not `notice`)
 * so the deployed bundle, which words only the notices it knows, shows nothing for it.
 */
export type WhyHereAlert =
  /** The Owner set the idea to Not pursuing and stopped your work on it. */
  | 'workStopped'
  /** An Owner reopened an idea you build. */
  | 'reopened'
  /** An Owner took over the plan interview you held. */
  | 'planTakenOver'
  /** The planning agent did not run your last turn (a failure or the spend ceiling, US-24). */
  | 'agentStopped';

/** Why a row is in a view. */
/** What moved on an idea you follow, when an unread notice says. */
export type ProgressNotice =
  | 'accepted'
  | 'planReady'
  | 'planClosed'
  | 'comment';

export type WhyHere =
  | {
      kind: 'agentQuestion';
      phase: 'idea' | 'plan';
      questionPreview: string;
      since: string;
      /** The agent addressed it to the idea's author (a problem-or-user question). */
      forAuthor?: boolean;
    }
  | { kind: 'mention'; by: PersonRef; since: string }
  /** Something a notice says waits on you: the plan is ready to read, or your question was answered. */
  | {
      kind: 'notice';
      notice:
        | 'planReady'
        | 'questionAnswered'
        | 'planOffered'
        | 'planHandedOver';
      since: string;
      by?: PersonRef;
    }
  | { kind: 'decision'; decision: WhyHereDecision; since: string }
  | { kind: 'alert'; alert: WhyHereAlert; since: string; by?: PersonRef }
  | { kind: 'awaitingReview'; since: string }
  | { kind: 'needsLead'; since: string }
  | { kind: 'reassign'; idleDays: number }
  | { kind: 'progress'; notice?: ProgressNotice }
  | { kind: 'shipped'; at: string };

export interface ItemRow {
  /** The opportunity uuid: what the existing vote endpoint takes. */
  id: string;
  code: string;
  title: string;
  shownStage: ShownStage;
  /** The older five-value stage. Kept on the wire for the deployed bundle; new surfaces read `ideaStage`. */
  stage: SimpleStage;
  /**
   * The one stage every surface shows (US-01): Rough idea, Drafted, Planning, Planned, Building,
   * Released or Not pursuing. Rows, filters, tabs and the stepper read this.
   */
  ideaStage: IdeaStage;
  /**
   * The stage a person set by hand from the card, already applied to `ideaStage`; null is Auto
   * (the stage worked out from the facts). The card's stage menu reads it to show which is which.
   */
  stageOverride: IdeaStage | null;
  /**
   * Who holds the plan interview now (one person at a time), so every card can say who leads the
   * idea before a builder is assigned. Absent when nobody does. `lead` (the builder) wins once set.
   */
  planningBy?: PersonRef;
  /**
   * The stage worked out from the facts, before any hand-set stage. The card's menu compares a pick
   * with it: picking the tab this stage already falls in clears the hand-set stage.
   */
  autoIdeaStage: IdeaStage;
  statusParts: ItemStatusParts;
  author: PersonRef;
  /** Where the idea came from (US-51): staff | consumer | pm_agent | debrief | migrated_builder_session. */
  source: string;
  /** For a PM Agent idea: the admin who accepted its card. Not the author, and given no author powers. */
  acceptedBy?: PersonRef;
  lead?: PersonRef;
  votes: number;
  /** Position in the composite-score queue (1 = first); null when the idea is not ranked. */
  queueRank: number | null;
  /** The composite ranking score, rounded to a whole number; null when the idea is not ranked. */
  score: number | null;
  /** When the idea was first created (ISO): the opportunity row's `createdAt`. */
  createdAt: string;
  votedByMe: boolean;
  starred: boolean;
  starredBy?: PersonRef;
  unread: boolean;
  whyHere?: WhyHere;
  goal?: { id: string; name: string };
  /** 'YYYY-MM' the Owner planned it for, or null when unscheduled. */
  plannedMonth: string | null;
  /** The Owner's size (S to XXL, stored lowercase), or null when not sized. */
  size: RoadmapOpportunityEffort | null;
  /** When it went live (ISO), only once Released; null otherwise. */
  releasedAt: string | null;
  updatedAt: string;
  stageSince: string;
  /** The one pending hand-over or claim of this card's builder, if any (2026-12-02). */
  pendingTransfer?: TransferView;
}

export type ItemDesignState =
  | 'none'
  | 'draft'
  | 'awaitingApproval'
  | 'approved';

export interface ItemDetail extends ItemRow {
  summary: {
    problem?: string;
    who?: string;
    outcome?: string;
    whyRanks?: unknown;
    images?: string[];
  };
  sessionId?: string;
  prd?: { readinessPct: number; versionNumber: number };
  design?: { state: ItemDesignState };
  runs: Array<{ id: string; phase: string; state: string; costUsd: number }>;
  prs: Array<{
    repo: string;
    number: number;
    url: string;
    state: 'open' | 'merged' | 'closed';
    ci?: 'pending' | 'passing' | 'failing';
  }>;
  releases: Array<{
    service: string;
    state: 'pending' | 'live' | 'failed';
    tag?: string;
    releasedAt?: string;
    repo: string;
    prNumber: number;
  }>;
  outcome?: {
    review?: unknown;
    /**
     * US-39: the next outcome review that waits for someone to record what they observed (a
     * manual success measure, due today or earlier, not yet recorded). Absent when none waits.
     */
    due?: { dueDate: string; metric: string | null };
  };
  spend?: { spentUsd: number; ceilingUsd: number };
  people: PersonRef[];
  can: ItemCan;
  /** Who holds the plan interview now (one at a time); absent when nobody does. */
  planHolder?: { id: number; name: string; as: 'owner' | 'author' };
  watchLevel: RoadmapWatchLevel;
  reviewState?: 'pending' | 'accepted' | 'declined';
  /**
   * An Owner submitted the draft without the idea agent's check (US-05): its checks and quality
   * bar were never graded. Present (true) only then.
   */
  notAgentChecked?: boolean;
  /** Present only for the author and Owners (D10, [FP-0992]). */
  declineReason?: string;
  /**
   * Where it started: who, when, how, and the rough idea as it was written
   * before the interview. Absent for an idea filed with no draft session.
   */
  origin?: ItemOrigin;
  /**
   * Everything that happened to it after the first word, oldest first, one
   * entry per milestone: submitted, planned, plan closed, builder assigned or
   * changed, build mode, releases going live, marked released, declined.
   * The conversation itself is the session transcript beside it.
   */
  timeline: ItemTimelineEntry[];
}

export interface ItemOrigin {
  startedAt: string;
  startedBy: PersonRef | null;
  captureMode: 'typed' | 'voice' | null;
  /** The idea as its author wrote it on the draft page. */
  roughIdea: string | null;
}

export type ItemTimelineKind =
  | 'submitted'
  | 'reviewed'
  | 'planning_started'
  | 'plan_claimed'
  | 'plan_released'
  | 'plan_closed'
  | 'plan_reopened'
  | 'lead_assigned'
  | 'lead_handed_back'
  | 'design_approved'
  | 'build_sent'
  | 'external_build'
  | 'build_mode_set'
  | 'release_live'
  | 'marked_released'
  | 'closed'
  | 'reopened'
  | 'item_edited'
  | 'answer_settled';

export interface ItemTimelineEntry {
  at: string;
  kind: ItemTimelineKind;
  actor: PersonRef | null;
  /**
   * Kind-specific facts, ids and values only (the UI writes the words):
   * lead_assigned { from, to } as PersonRefs; build_mode_set { from, to };
   * reviewed { decision }; item_edited { field }; release_live { service, tag }.
   */
  detail?: Record<string, unknown>;
}

export interface ForYouSections {
  needsYou: ItemRow[];
  yourIdeas: ItemRow[];
  watching: ItemRow[];
  recentlyShipped: ItemRow[];
}

/**
 * To triage is the Backlog: every idea nobody leads yet, in one list. Ideas that already have a
 * lead are Being built and live under Leading, not here.
 */
export interface ToTriageSections {
  backlog: ItemRow[];
}

export type ItemListResponse =
  | { sections: ForYouSections }
  | { sections: ToTriageSections }
  | { rows: ItemRow[]; nextCursor?: string; total: number };

export interface ItemSearchResponse {
  items: ItemRow[];
  recent: ItemRow[];
}
