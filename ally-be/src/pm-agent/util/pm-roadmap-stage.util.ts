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
