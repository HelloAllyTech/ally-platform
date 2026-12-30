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
 * `/product-updates` (chunk 10k): a Product Hub holder lands on the Hub's Updates; everyone else
 * gets the page exactly as before: inside the old Roadmap's frame with a Roadmap role, the page
 * alone without one (a blog editor outside the Roadmap).
 */
const s = vi.hoisted(() => ({ features: [] as string[], role: "none" as string }));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<object>()),
  useUser: () => ({ user: { id: 7 }, permissions: ["edit:admin:blogs"], features: s.features }),
}));
vi.mock("../../Builder/roadmap/RoadmapFrame", () => ({
  RoadmapFrame: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="old-frame">{children}</div>
  ),
}));
vi.mock("../../Opportunity/access/RoadmapGate", () => ({
  RoadmapGate: ({
    children,
    fallback,
  }: {
    children: React.ReactNode;
    fallback: React.ReactNode;
  }) => (s.role === "none" ? <>{fallback}</> : <>{children}</>),
}));
vi.mock("../../ProductUpdates/ProductUpdates", () => ({
  ProductUpdates: () => <p>old product updates</p>,
}));

const { ProductUpdatesRoute } = await import("../RoadmapProductUpdatesPage");

const renderRoute = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.PRODUCT_UPDATES]}>
      <Routes>
        <Route path={ROUTES.PRODUCT_UPDATES} element={<ProductUpdatesRoute />} />
        <Route path={`${ROUTES.PRODUCT_HUB}/updates`} element={<p>hub updates</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  s.features = ["product_updates"];
  s.role = "none";
});

describe("/product-updates", () => {
  it("is the page alone, unchanged, for a blog editor with no Roadmap role", () => {
    renderRoute();
    expect(screen.getByText("old product updates")).toBeTruthy();
    expect(screen.queryByTestId("old-frame")).toBeNull();
    expect(screen.queryByText("hub updates")).toBeNull();
  });

  it("is the page in the Roadmap's frame, unchanged, for someone with a Roadmap role", () => {
    s.role = "idea";
    s.features = ["product_updates", "product_roadmap"];
    renderRoute();
    expect(screen.getByTestId("old-frame")).toBeTruthy();
    expect(screen.getByText("old product updates")).toBeTruthy();
  });

  it.each(["none", "idea"])(
    "sends a Product Hub holder to the Hub's Updates (Roadmap role %s)",
    role => {
      s.role = role;
      s.features = ["product_updates", "product_hub"];
      renderRoute();
      expect(screen.getByText("hub updates")).toBeTruthy();
      expect(screen.queryByText("old product updates")).toBeNull();
    },
  );
});
