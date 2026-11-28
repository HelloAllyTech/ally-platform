import type { RoadmapPlanReadiness } from "../../../api/roadmapPlanning";

/**
 * US-02: the PRD and Design tabs read the plan's ONE readiness answer (the plan state's
 * `readiness`), not Builder's rubric alone, which can read ready while the success measure, a
 * review or the design is still open. Builder's rubric stays the fallback for an older server.
 */
export const prdTabReadiness = <T extends { ready: boolean }>(
  rubric: T,
  plan: RoadmapPlanReadiness | null | undefined,
): T => (plan ? { ...rubric, ready: plan.ready } : rubric);

/** The Design tab's "PRD ready": the plan readiness's PRD row, else Builder's rubric. */
export const designPrdReady = (
  rubricReady: boolean | undefined,
  plan: RoadmapPlanReadiness | null | undefined,
): boolean => {
  const row = plan?.items.find(i => i.id === "prd");
  return row ? row.met : !!rubricReady;
};
