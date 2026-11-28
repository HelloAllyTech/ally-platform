import { describe, expect, it } from "vitest";

import type { RoadmapPlanReadiness } from "../../../api/roadmapPlanning";
import { designPrdReady, prdTabReadiness } from "../utils/planReadiness";

const plan = (prdMet: boolean, ready: boolean): RoadmapPlanReadiness => ({
  ready,
  summary: ready ? "Everything is in place: the plan is ready." : "1 of 5 in place. Next: …",
  items: [
    { id: "prd", label: "PRD", met: prdMet, who: "agent", where: "conversation" },
    { id: "measure", label: "Measure", met: ready, who: "planner", where: "measure" },
  ],
});

describe("US-02: the PRD and Design tabs read the plan's one readiness answer", () => {
  it("the PRD tab does not say ready while the plan is not, even if Builder's rubric is met", () => {
    const rubric = { ready: true, sections: [] };
    expect(prdTabReadiness(rubric, plan(true, false))).toEqual({ ready: false, sections: [] });
    expect(prdTabReadiness(rubric, plan(true, true)).ready).toBe(true);
  });
  it("falls back to Builder's rubric when the server sends no plan readiness", () => {
    expect(prdTabReadiness({ ready: true }, null).ready).toBe(true);
    expect(designPrdReady(true, undefined)).toBe(true);
  });
  it("the Design tab's PRD ready is the plan readiness's PRD row", () => {
    expect(designPrdReady(true, plan(false, false))).toBe(false);
    expect(designPrdReady(false, plan(true, false))).toBe(true);
  });
});
