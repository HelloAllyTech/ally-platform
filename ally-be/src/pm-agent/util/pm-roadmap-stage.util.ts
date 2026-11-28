import {
  ideaStageOf,
  type IdeaStage,
  type ShownStage,
} from 'src/product-planning/util/plan-stage.util';

/**
 * The stage the Roadmap shows for a filed PM Agent idea, as far as the PM Agent needs it
 * (US-20). A read-only, coarse mirror of `deriveItemStage` (product-planning/util/plan-stage.util.ts):
 * the PM port reads three columns in one query instead of loading the whole board's read model.
 * The order of the checks is the same as there.
 *
 * Shown stages: submitted (awaiting review) | accepted | planning | building | shipped |
 * declined | closed (not pursuing: archived, or a closed plan).
 */
export function pmRoadmapStageOf(facts: {
  reviewState: string | null;
  opportunityStage: string;
  sessionPlanStage: string | null;
  planningStarted: boolean;
}): string {
  if (facts.reviewState === 'declined') return 'declined';
  if (
    facts.sessionPlanStage === 'closed' ||
    facts.opportunityStage === 'archived'
  ) {
    return 'closed';
  }
  if (
    facts.opportunityStage === 'released' ||
    ['launching', 'measuring', 'learned'].includes(facts.sessionPlanStage ?? '')
  ) {
    return 'shipped';
  }
  if (facts.reviewState === 'pending') return 'submitted';
  if (facts.sessionPlanStage === 'building') return 'building';
  if (
    facts.planningStarted ||
    ['prd', 'design', 'ready'].includes(facts.sessionPlanStage ?? '')
  ) {
    return 'planning';
  }
  return 'accepted';
}

/**
 * The one stage word the Roadmap shows (US-01), for the card's Tracking stepper and label. Built
 * on the shown stage above and the same `ideaStageOf` every Roadmap surface uses, from the plan's
 * own stamps: Plan is ready (`planClosed`) or the ready step makes it Planned; outside mode or a
 * sent brief is work, so Building. A linked pull request is not read here (the board reads it);
 * the card catches up on its next sync once the plan session records the build.
 */
export function pmIdeaStageOf(facts: {
  reviewState: string | null;
  opportunityStage: string;
  sessionPlanStage: string | null;
  planningStarted: boolean;
  planClosed?: boolean;
  outsideWork?: boolean;
}): IdeaStage {
  const shown = pmRoadmapStageOf(facts) as ShownStage;
  if ((shown === 'accepted' || shown === 'planning') && facts.outsideWork) {
    return 'building';
  }
  if (shown !== 'planning') return ideaStageOf(shown);
  return facts.planClosed || facts.sessionPlanStage === 'ready'
    ? 'planned'
    : 'planning';
}
