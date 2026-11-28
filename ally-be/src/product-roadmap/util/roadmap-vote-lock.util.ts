/**
 * The facts the vote endpoint reads about one idea (RoadmapAllocationService.setVotes). Raw
 * columns, not the read model, so the endpoint stays one query; `capabilitiesFor`'s `vote` and
 * `withdrawVote` say the same thing from the read model, and a spec holds the two together.
 */
export interface VoteLockFacts {
  reviewState: string | null;
  /** The legacy board stage: 'new' | 'prioritised' | 'released' | 'archived'. */
  stage: string;
  /** The plan was closed as not pursuing (`plan.closed`, confirmed). */
  notPursuing: boolean;
  /** Someone is assigned to build it (`builder_sessions.leadUserId`). */
  hasLead: boolean;
}

export type VoteLockReason = 'declined' | 'released' | 'closed' | 'being built';

/** The reason in the stage words people see (US-01), for the refusal message. */
export const VOTE_LOCK_WORDS: Record<VoteLockReason, string> = {
  declined: 'Not pursuing',
  closed: 'Not pursuing',
  released: 'Released',
  'being built': 'assigned to a builder',
};

/**
 * Why votes on this idea are locked, or null while they are open. Votes are open in To do and
 * lock once a builder is assigned (lifecycle 2026-11-18). Pure.
 */
export function voteLockReason(facts: VoteLockFacts): VoteLockReason | null {
  if (facts.reviewState === 'declined') return 'declined';
  if (facts.stage === 'released') return 'released';
  if (facts.stage === 'archived' || facts.notPursuing) return 'closed';
  if (facts.hasLead) return 'being built';
  return null;
}

/**
 * US-16: votes on an idea nobody will build (declined or closed) can be taken back, so they are
 * not trapped. Votes on a released or assigned idea stay: they are the record of what got it there.
 */
export function votesWithdrawable(reason: VoteLockReason | null): boolean {
  return reason === 'declined' || reason === 'closed';
}
