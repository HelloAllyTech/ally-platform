import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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
 * `/roadmap/manual[/:slug]` (chunk 10j): a Product Hub holder lands on the Hub's Manual, on the same
 * page; everyone else gets the old Manual exactly as before.
 */
const s = vi.hoisted(() => ({ features: [] as string[] }));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<object>()),
  useUser: () => ({ user: { id: 7 }, permissions: [], features: s.features }),
}));

const { ManualHubRedirect } = await import("../ManualHubRedirect");

const Where: React.FC = () => <span data-testid="where">{useLocation().pathname}</span>;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        {[ROUTES.ROADMAP_MANUAL, ROUTES.ROADMAP_MANUAL_PAGE(":slug")].map(route => (
          <Route
            key={route}
            path={route}
            element={
              <ManualHubRedirect>
                <p>old manual</p>
              </ManualHubRedirect>
            }
          />
        ))}
        <Route path={`${ROUTES.PRODUCT_HUB}/manual/*`} element={<p>hub manual</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

beforeEach(() => {
  s.features = ["product_roadmap", "product_manual"];
});

describe("/roadmap/manual", () => {
  it("is unchanged without the Product Hub toggle", () => {
    renderAt("/roadmap/manual/scores");
    expect(screen.getByText("old manual")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/roadmap/manual/scores");
    expect(screen.queryByText("hub manual")).toBeNull();
  });

  it("sends a Product Hub holder to the Hub's Manual, front page or the same page", () => {
    s.features = ["product_roadmap", "product_manual", "product_hub"];
    const { unmount } = renderAt("/roadmap/manual");
    expect(screen.getByText("hub manual")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/manual");
    unmount();
    renderAt("/roadmap/manual/scores");
    expect(screen.queryByText("old manual")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/manual/scores");
  });
});
