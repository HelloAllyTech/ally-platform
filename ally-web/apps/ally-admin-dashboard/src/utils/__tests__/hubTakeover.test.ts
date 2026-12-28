import { describe, expect, it } from "vitest";

import { hubClosesOldRoadmap, hubTakesOverOldRoadmap, oldRoadmapTakeover } from "../hubTakeover";

describe("the old Roadmap once the Hub is open", () => {
  it("hands over for a Product Hub holder, and changes nothing for anyone else", () => {
    expect(oldRoadmapTakeover.on).toBe(true);
    expect(hubTakesOverOldRoadmap(["product_hub", "product_roadmap", "product_manual"])).toBe(true);
    expect(hubTakesOverOldRoadmap(["product_roadmap"])).toBe(false);
    expect(hubTakesOverOldRoadmap(undefined)).toBe(false);
  });

  it("closes the old list to Hub holders, except whoever runs the Hub's Settings", () => {
    expect(hubClosesOldRoadmap(["product_hub"])).toBe(true);
    expect(hubClosesOldRoadmap(["product_hub", "product_hub_settings"])).toBe(false);
    expect(hubClosesOldRoadmap(["product_roadmap"])).toBe(false);
    expect(hubClosesOldRoadmap(undefined)).toBe(false);
  });

  it("does nothing while switched off", () => {
    oldRoadmapTakeover.on = false;
    try {
      expect(hubTakesOverOldRoadmap(["product_hub"])).toBe(false);
      expect(hubClosesOldRoadmap(["product_hub"])).toBe(false);
    } finally {
      oldRoadmapTakeover.on = true;
    }
  });
});
