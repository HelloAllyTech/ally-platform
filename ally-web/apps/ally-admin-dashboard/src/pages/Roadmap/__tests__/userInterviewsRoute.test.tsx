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
 * `/user-interviews` (chunk 10e): a Product Hub holder lands on the Hub's Interviews; everyone else
 * gets the page exactly as before, inside the old Roadmap's frame.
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
vi.mock("../areas/InterviewsTab", () => ({
  InterviewsTab: () => <p>old interviews</p>,
}));

const { UserInterviewsRoute } = await import("../RoadmapAreaPages");

const renderRoute = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.USER_INTERVIEWS]}>
      <Routes>
        <Route path={ROUTES.USER_INTERVIEWS} element={<UserInterviewsRoute />} />
        <Route path={`${ROUTES.PRODUCT_HUB}/interviews`} element={<p>hub interviews</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  s.features = ["product_roadmap"];
});

describe("/user-interviews", () => {
  it("is unchanged without the Product Hub toggle", () => {
    renderRoute();
    expect(screen.getByTestId("old-frame")).toBeTruthy();
    expect(screen.getByText("old interviews")).toBeTruthy();
    expect(screen.queryByText("hub interviews")).toBeNull();
  });

  it("sends a Product Hub holder to the Hub's Interviews", () => {
    s.features = ["product_roadmap", "product_hub"];
    renderRoute();
    expect(screen.getByText("hub interviews")).toBeTruthy();
    expect(screen.queryByTestId("old-frame")).toBeNull();
  });
});
