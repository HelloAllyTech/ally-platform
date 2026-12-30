import type { RoadmapRole } from "@types";

import { useRoadmapRoleIfKnown } from "../Opportunity/access/roadmapRoleContext";

/**
 * What this reader's Roadmap role lets them do in the PM Agent (US-52), the same split the server
 * enforces in `PmAgentAccessService`:
 *  - review (accept, reject, feedback, answer, skip, retry, dismiss, keep a lesson): Idea or above,
 *    because an accept files an idea;
 *  - configure (settings, budget, mandate, the on/off switch, Run now, memory and lesson edits,
 *    the lessons job): Owner only.
 * Anything the role cannot do is hidden rather than left to answer 403. With no role in view (a
 * page rendered outside the Roadmap) nothing is hidden: the server still decides.
 */
export interface PmAgentAccess {
  canReview: boolean;
  canConfigure: boolean;
}

const REVIEW_ROLES: RoadmapRole[] = ["idea", "builder", "owner"];

export const pmAgentAccessFor = (role: RoadmapRole | null): PmAgentAccess =>
  role === null
    ? { canReview: true, canConfigure: true }
    : { canReview: REVIEW_ROLES.includes(role), canConfigure: role === "owner" };

export const usePmAgentAccess = (): PmAgentAccess =>
  pmAgentAccessFor(useRoadmapRoleIfKnown()?.role ?? null);
