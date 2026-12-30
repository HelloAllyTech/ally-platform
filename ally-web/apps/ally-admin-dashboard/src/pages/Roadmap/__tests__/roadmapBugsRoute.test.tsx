import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ROUTES } from "@constants";

import { oldRoadmapTakeover } from "@utils";

// These cover the cut-over, when the old Roadmap hands these pages to the Hub (hubTakeover.ts).
beforeAll(() => {
  oldRoadmapTakeover.on = true;
});
afterAll(() => {
  oldRoadmapTakeover.on = false;
});

/**
 * `/roadmap/bugs` (chunk 10l): a Product Hub holder lands on the Hub's Bugs; everyone else gets
 * the old tab exactly as before, inside the old Roadmap's frame.
 */
const s = vi.hoisted(() => ({ features: [] as string[] }));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<object>()),
  useUser: () => ({ user: { id: 7 }, permissions: [], features: s.features }),
}));
vi.mock("../../Builder/roadmap/RoadmapFrame", () => ({
  RoadmapFrame: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="old-frame">{children}</div>
  ),
}));
vi.mock("../areas/BugsTab", () => ({ BugsTab: () => <p>old bugs</p> }));
vi.mock("../../Builder/roadmap/components/RoadmapAreaHeader", () => ({
  RoadmapAreaHeader: () => null,
}));
vi.mock("../../Builder/roadmap/components/RoadmapBottomBar", () => ({
  RoadmapBottomBar: () => null,
}));
vi.mock("../../Opportunity/hooks/useRoadmapBreakpoint", () => ({
  useRoadmapBreakpoint: () => "desktop",
}));

const { RoadmapBugsRoute } = await import("../RoadmapAreaPages");

const renderRoute = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.ROADMAP_BUGS]}>
      <Routes>
        <Route path={ROUTES.ROADMAP_BUGS} element={<RoadmapBugsRoute />} />
        <Route path={`${ROUTES.PRODUCT_HUB}/bugs`} element={<p>hub bugs</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  s.features = ["product_roadmap"];
});

describe("/roadmap/bugs", () => {
  it("is unchanged without the Product Hub toggle", () => {
    renderRoute();
    expect(screen.getByTestId("old-frame")).toBeTruthy();
    expect(screen.getByText("old bugs")).toBeTruthy();
    expect(screen.queryByText("hub bugs")).toBeNull();
  });

  it("sends a Product Hub holder to the Hub's Bugs", () => {
    s.features = ["product_roadmap", "product_hub"];
    renderRoute();
    expect(screen.getByText("hub bugs")).toBeTruthy();
    expect(screen.queryByTestId("old-frame")).toBeNull();
  });
});
