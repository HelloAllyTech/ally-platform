import "@constants";
import { describe, expect, it } from "vitest";

import { canSeePmAgent } from "../pm-agent/access";

describe("who gets the PM Agent in the Hub", () => {
  it("is whoever could open its old page", () => {
    const perms = ["view:admin:product-roadmap"];
    expect(canSeePmAgent(perms, ["pm_agent", "product_roadmap"])).toBe(true);
    expect(canSeePmAgent(perms, ["product_roadmap"])).toBe(false);
    expect(canSeePmAgent([], ["pm_agent", "product_roadmap"])).toBe(false);
  });
});
