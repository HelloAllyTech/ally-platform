import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, ROUTES } from "@constants";

const h = vi.hoisted(() => ({
  isOwner: false,
  stateSkips: [] as boolean[],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // The Queue tab's own count, as in RoadmapNavTabs.test.tsx.
  useGetRoadmapNeedsYouQuery: () => ({ data: { count: 0, items: [], agents: [], unread: 0 } }),
  useGetPmAgentFeedStateQuery: () => ({ data: { queue: { open: 0, needsYou: 0 } } }),
  useGetStrategyAgentMeQuery: () => ({ data: { canRead: true, isOwner: h.isOwner } }),
  useGetStrategyAgentStateQuery: (_arg: unknown, options: { skip?: boolean }) => {
    h.stateSkips.push(Boolean(options?.skip));
    return { data: options?.skip ? undefined : { badge: { count: 4, items: [] } } };
  },
}));

import { MoreSheetContent } from "../../Builder/roadmap/components/RoadmapAreaNav";
import { RoadmapTopNav, tabFor } from "../../Builder/roadmap/components/RoadmapTopNav";
import { copy } from "../copy";

const withStore = (features: string[], node: React.ReactNode, path: string = ROUTES.ROADMAP) => {
  const store = configureStore({ reducer: { user: () => ({ features, permissions: [] }) } });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
    </Provider>,
  );
};

const strategyTab = () => screen.getByRole("link", { name: new RegExp(`^${copy.tabLabel}`) });

describe("Roadmap's Strategy tab", () => {
  beforeEach(() => {
    h.isOwner = false;
    h.stateSkips.length = 0;
  });

  it("is the tab /roadmap/strategy is on", () => {
    expect(tabFor(ROUTES.ROADMAP_STRATEGY)).toBe("strategy");
    expect(tabFor(`${ROUTES.ROADMAP_STRATEGY}?view=settings`)).toBe("strategy");
  });

  it("sits in the top tabs for every Roadmap reader, with no count", () => {
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.ROADMAP_STRATEGY);
    expect(strategyTab()).toHaveAttribute("href", ROUTES.ROADMAP_STRATEGY);
    expect(strategyTab()).toHaveAttribute("aria-current", "page");
    expect(screen.queryByLabelText(copy.tabBadgeLabel(4))).toBeNull();
  });

  it("shows the owner's count when /me confirms the owner", () => {
    h.isOwner = true;
    withStore([FeatureToggleKey.STRATEGY_AGENT], <RoadmapTopNav phone={false} />);
    expect(strategyTab()).toHaveTextContent("4");
    expect(screen.getByLabelText(copy.tabBadgeLabel(4))).toBeVisible();
  });

  it("reads no state, and shows no count, when the toggle is on but /me says not the owner", () => {
    withStore([FeatureToggleKey.STRATEGY_AGENT], <RoadmapTopNav phone={false} />);
    expect(screen.queryByLabelText(copy.tabBadgeLabel(4))).toBeNull();
    expect(h.stateSkips.length).toBeGreaterThan(0);
    expect(h.stateSkips.every(Boolean)).toBe(true);
  });

  it("is in the phone's More sheet", () => {
    withStore([], <MoreSheetContent role="idea" onNavigate={vi.fn()} />);
    expect(screen.getByRole("link", { name: copy.tabLabel })).toHaveAttribute(
      "href",
      ROUTES.ROADMAP_STRATEGY,
    );
  });
});
