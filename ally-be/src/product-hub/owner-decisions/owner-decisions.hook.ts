import type { EntityManager } from 'typeorm';

/**
 * 12-15 (HP11): what PieceStateService and CaptureService call on the product owners' decisions,
 * so those services need not import OwnerDecisionsService (and its writers) themselves.
 */
export interface OwnerDecisionHook {
  /** After a piece write commits: a settled idea never sent before goes to the product owners. */
  afterPieceWrite(ideaId: string): void;
  /** The creator closed the idea: a waiting decision is withdrawn. */
  withdraw?(ideaId: string): Promise<void>;
  /** Reopen after a rejection resumes the interview. True when it did. */
  resumeAfterReject?(userId: number, ideaId: string): Promise<boolean>;
}

export const OWNER_DECISION_HOOK = Symbol('OWNER_DECISION_HOOK');

/**
 * The weekly generator's side of a decision on an `agent` row (plan.md HP11 hand-off). Accept and
 * Reject call it inside the decision's transaction, so its throw undoes the claim. Until the
 * generator registers it, an `agent` row cannot be decided (and none exists yet).
 */
export interface GeneratedDraftDecisionPort {
  /** Write the Opportunity from the draft, link it to the draft, mark the draft accepted. */
  accept(
    m: EntityManager,
    o: {
      decisionId: string;
      generatedDraftId: string;
      decidedBy: number;
      leaderUserId: number;
      /** 12-29: the parts approved, by their place in `miniPrd.userStories` (absent: all). */
      keep?: number[];
      /** 12-29: `version` of the draft as the product owner read it; refused when it changed since. */
      version?: string;
    },
  ): Promise<{
    opportunityId: string;
    code: string;
    title: string;
    /** Piece 12: the idea it made, and whether it got pieces and evidence like a manual one. */
    ideaId?: string;
    pinned?: boolean;
  }>;
  /**
   * After the accept commits: the PRD writer writes the full PRD (12-24: on every accept), and
   * the success signal's figure is saved (12-25).
   */
  afterAccept?(out: {
    opportunityId?: string;
    ideaId?: string;
    pinned?: boolean;
  }): void;
  /** Mark the draft rejected. Nobody reopens a generated draft; the feedback stays on the row. */
  reject(
    m: EntityManager,
    o: {
      decisionId: string;
      generatedDraftId: string;
      decidedBy: number;
      feedback: string;
    },
  ): Promise<void>;
  /** 12-29: the product owner sent it back with a comment: it is written again next. */
  sendBack?(
    m: EntityManager,
    o: { generatedDraftId: string; decidedBy: number; comment: string },
  ): Promise<void>;
  /** 12-29: a place came free on the shelf (after any decision commits). */
  placeFree?(now?: boolean): void;
}

export const GENERATED_DRAFT_DECISIONS = Symbol('GENERATED_DRAFT_DECISIONS');
