import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, ROUTES, en } from "@constants";
import { resolveRouteMeta } from "@routes/routeMeta";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // US-40: the Needs you count on the Queue tab.
  useGetRoadmapNeedsYouQuery: () => ({ data: { count: 2, items: [], agents: [], unread: 0 } }),
}));

import { MoreSheetContent } from "../../components/RoadmapAreaNav";
import { RoadmapTopNav } from "../../components/RoadmapTopNav";

import { oldRoadmapTakeover } from "@utils";

// These cover the cut-over, when the old Roadmap hands these pages to the Hub (hubTakeover.ts).
beforeAll(() => {
  oldRoadmapTakeover.on = true;
});
afterAll(() => {
  oldRoadmapTakeover.on = false;
});

const withStore = (features: string[], node: React.ReactNode, path = "/roadmap") => {
  const store = configureStore({
    reducer: { user: () => ({ features, permissions: [] as string[] }) },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
    </Provider>,
  );
};

describe("Product Manual tab", () => {
  it("is hidden without the product_manual toggle", () => {
    withStore([], <RoadmapTopNav phone={false} />);
    expect(screen.queryByRole("link", { name: en.productManual.tab })).toBeNull();
  });

  it("shows with the toggle and is current on a manual page", () => {
    withStore(
      [FeatureToggleKey.PRODUCT_MANUAL],
      <RoadmapTopNav phone={false} />,
      "/roadmap/manual/scores",
    );
    const tab = screen.getByRole("link", { name: en.productManual.tab });
    expect(tab).toHaveAttribute("href", ROUTES.ROADMAP_MANUAL);
    expect(tab).toHaveAttribute("aria-current", "page");
  });

  it("is in the phone's More sheet only with the toggle", () => {
    const { unmount } = withStore([], <MoreSheetContent role="idea" onNavigate={vi.fn()} />);
    expect(screen.queryByRole("link", { name: en.productManual.tab })).toBeNull();
    unmount();
    withStore(
      [FeatureToggleKey.PRODUCT_MANUAL],
      <MoreSheetContent role="idea" onNavigate={vi.fn()} />,
    );
    expect(screen.getByRole("link", { name: en.productManual.tab })).toBeInTheDocument();
  });

  // Chunk 10j: a Product Hub holder reads the manual in the Hub; nobody else sees a change.
  it("leaves the tab row and the More sheet for a Product Hub holder only", () => {
    const both = [FeatureToggleKey.PRODUCT_MANUAL, FeatureToggleKey.PRODUCT_HUB];
    const { unmount } = withStore(both, <RoadmapTopNav phone={false} />);
    expect(screen.queryByRole("link", { name: en.productManual.tab })).toBeNull();
    unmount();
    const sheet = withStore(both, <MoreSheetContent role="idea" onNavigate={vi.fn()} />);
    expect(screen.queryByRole("link", { name: en.productManual.tab })).toBeNull();
    sheet.unmount();
    // The Hub toggle alone (no product_manual) changes nothing either: still no tab.
    withStore([FeatureToggleKey.PRODUCT_HUB], <RoadmapTopNav phone={false} />);
    expect(screen.queryByRole("link", { name: en.productManual.tab })).toBeNull();
  });

  it("has a title and hangs off the Roadmap in the route table", () => {
    expect(FeatureToggleKey.PRODUCT_MANUAL).toBe("product_manual");
    expect(ROUTES.ROADMAP_MANUAL_PAGE("scores")).toBe("/roadmap/manual/scores");
    const meta = resolveRouteMeta("/roadmap/manual/scores");
    expect(meta.title).toBe(en.productManual.title);
    expect(meta.fullBleed).toBe(true);
  });
});
