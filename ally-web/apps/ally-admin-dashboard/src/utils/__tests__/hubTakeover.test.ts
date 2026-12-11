import { describe, expect, it } from "vitest";

import { hubTakesOverOldRoadmap, oldRoadmapTakeover } from "../hubTakeover";

describe("the old Roadmap while the Hub is tested", () => {
  it("is off: a Product Hub holder keeps every old Roadmap page", () => {
    expect(oldRoadmapTakeover.on).toBe(false);
    expect(hubTakesOverOldRoadmap(["product_hub", "product_roadmap", "product_manual"])).toBe(
      false,
    );
    expect(hubTakesOverOldRoadmap(["product_roadmap"])).toBe(false);
    expect(hubTakesOverOldRoadmap(undefined)).toBe(false);
  });

  it("once switched on, moves only Product Hub holders", () => {
    oldRoadmapTakeover.on = true;
    try {
      expect(hubTakesOverOldRoadmap(["product_hub"])).toBe(true);
      expect(hubTakesOverOldRoadmap(["product_roadmap"])).toBe(false);
    } finally {
      oldRoadmapTakeover.on = false;
    }
  });
});
