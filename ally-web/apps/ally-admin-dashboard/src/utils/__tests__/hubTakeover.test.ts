import { describe, expect, it } from "vitest";

import { holdsProductHub } from "../hubTakeover";

describe("who the old Roadmap's addresses open the Hub for", () => {
  it("is a Product Hub holder and nobody else", () => {
    expect(holdsProductHub(["product_hub", "product_roadmap"])).toBe(true);
    expect(holdsProductHub(["product_roadmap", "pm_agent"])).toBe(false);
    expect(holdsProductHub([])).toBe(false);
    expect(holdsProductHub(null)).toBe(false);
    expect(holdsProductHub(undefined)).toBe(false);
  });
});
