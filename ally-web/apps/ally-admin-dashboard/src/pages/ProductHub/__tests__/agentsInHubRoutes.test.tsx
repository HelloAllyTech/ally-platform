import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `/roadmap/strategy` and `/roadmap/suggested`: the Strategy Agent and the PM Agent moved into the
 * Product Hub (owner, 2026-12-20). A Hub holder lands in the Hub; everyone else keeps the old page.
 */
const w = vi.hoisted(() => ({ features: [] as string[] }));

vi.mock("@hooks", () => ({ useUser: () => ({ features: w.features }) }));
vi.mock("@pages/Roadmap/strategy/RoadmapStrategyPage", () => ({
  RoadmapStrategyPage: () => <p>old strategy page</p>,
}));
vi.mock("@pages/Roadmap/RoadmapSuggestedPage", () => ({
  RoadmapSuggestedPage: () => <p>old suggested page</p>,
}));

const { RoadmapStrategyRoute } = await import("@pages/Roadmap/strategy/RoadmapStrategyRoute");
const { RoadmapSuggestedRoute } = await import("@pages/Roadmap/RoadmapSuggestedRoute");
const { canSeePmAgent } = await import("../pm-agent/access");
const { hubHoldsAgents } = await import("@utils/hubTakeover");

const Where: React.FC = () => {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</p>;
};

const at = (path: string, element: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/roadmap/strategy" element={element} />
        <Route path="/roadmap/suggested" element={element} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the old Strategy and PM Agent routes", () => {
  beforeEach(() => {
    w.features = [];
  });

  it("send a Product Hub holder into the Hub, keeping the query", () => {
    w.features = ["product_hub"];
    at("/roadmap/strategy?view=targets", <RoadmapStrategyRoute />);
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/strategy?view=targets");
  });

  it("send a Product Hub holder to the PM Agent in the Hub, keeping the query and the card", () => {
    w.features = ["product_hub"];
    at("/roadmap/suggested?view=tracking#card-1", <RoadmapSuggestedRoute />);
    expect(screen.getByTestId("where").textContent).toBe(
      "/product-hub/pm-agent?view=tracking#card-1",
    );
  });

  it("leave both pages exactly as they were for everyone else", () => {
    w.features = ["strategy_agent"];
    at("/roadmap/strategy", <RoadmapStrategyRoute />);
    expect(screen.getByText("old strategy page")).toBeTruthy();
  });

  it("leave the PM Agent page as it was for everyone else", () => {
    w.features = ["pm_agent"];
    at("/roadmap/suggested", <RoadmapSuggestedRoute />);
    expect(screen.getByText("old suggested page")).toBeTruthy();
  });
});

describe("who gets the agents in the Hub", () => {
  it("shows the PM Agent to whoever could open its old page, and the old tabs go for Hub holders", () => {
    const perms = ["view:admin:product-roadmap"];
    expect(canSeePmAgent(perms, ["pm_agent", "product_roadmap"])).toBe(true);
    expect(canSeePmAgent(perms, ["product_roadmap"])).toBe(false);
    expect(canSeePmAgent([], ["pm_agent", "product_roadmap"])).toBe(false);
    expect(hubHoldsAgents(["product_hub"])).toBe(true);
    expect(hubHoldsAgents(["pm_agent"])).toBe(false);
    expect(hubHoldsAgents(null)).toBe(false);
  });
});
