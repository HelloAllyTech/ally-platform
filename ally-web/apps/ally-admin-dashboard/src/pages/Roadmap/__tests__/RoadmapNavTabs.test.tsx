import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, ROUTES, en } from "@constants";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapPreferencesQuery: () => ({ data: undefined }),
  // US-40: the Needs you count on the Queue tab.
  useGetRoadmapNeedsYouQuery: () => ({ data: { count: 2, items: [], agents: [], unread: 0 } }),
  useSetRoadmapPreferencesMutation: () => [vi.fn(), { isLoading: false }],
  useGetPmAgentFeedStateQuery: () => ({ data: { queue: { open: 3, needsYou: 1 } } }),
}));

import { MoreSheetContent } from "../components/RoadmapAreaNav";
import { RoadmapTopNav, tabFor } from "../components/RoadmapTopNav";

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

describe("which Roadmap tab a URL is on (US-41)", () => {
  it.each([
    [ROUTES.ROADMAP, "queue"],
    [ROUTES.ROADMAP_IDEA("IDEA-0012"), "queue"],
    [ROUTES.ROADMAP_DRAFTS, "drafts"],
    [ROUTES.ROADMAP_SUGGESTED, "suggested"],
    [ROUTES.ROADMAP_BUGS, "bugs"],
    [ROUTES.ROADMAP_AGENT, "agent"],
    [ROUTES.ROADMAP_AGENT_SECTION("rules"), "agent"],
    [ROUTES.ROADMAP_SETTINGS, "settings"],
    [ROUTES.ROADMAP_MEASURES, "measures"],
    [ROUTES.ROADMAP_MANUAL_PAGE("scores"), "manual"],
    // Pages of the frame that live outside /roadmap: the Queue must not be underlined on them.
    [ROUTES.USER_INTERVIEWS, "interviews"],
  ])("%s is the %s tab", (path, tab) => {
    expect(tabFor(path)).toBe(tab);
  });
});

describe("Roadmap's top tabs", () => {
  it("underlines User Interviews, not the Queue, on the User Interviews page", () => {
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.USER_INTERVIEWS);
    expect(screen.getByRole("link", { name: en.nav.items.userInterviews })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const queue = screen.getByRole("link", {
      name: new RegExp(`^${en.roadmapV2.mobile.queue}`),
    });
    expect(queue).not.toHaveAttribute("aria-current");
  });

  it("shows the Needs you count on the Queue tab, visibly (US-40)", () => {
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.ROADMAP);
    const queue = screen.getByRole("link", {
      name: new RegExp(`^${en.roadmapV2.mobile.queue}`),
    });
    expect(queue).toHaveTextContent("2");
    expect(screen.getByLabelText(en.roadmapV2.mobile.forYouBadge(2))).toBeVisible();
  });

  it("shows Suggested drafts to a holder of the pm_agent toggle, with its count, and marks it current", () => {
    withStore(
      [FeatureToggleKey.PM_AGENT],
      <RoadmapTopNav phone={false} />,
      ROUTES.ROADMAP_SUGGESTED,
    );
    const tab = screen.getByRole("link", { name: /Suggested drafts/ });
    expect(tab).toHaveAttribute("href", ROUTES.ROADMAP_SUGGESTED);
    expect(tab).toHaveAttribute("aria-current", "page");
    expect(tab).toHaveTextContent("4");
  });

  it("hides Suggested drafts without the pm_agent toggle", () => {
    withStore([], <RoadmapTopNav phone={false} />);
    expect(screen.queryByRole("link", { name: /Suggested drafts/ })).toBeNull();
  });

  it("puts Suggested drafts and User Interviews in the phone's More sheet", () => {
    withStore([FeatureToggleKey.PM_AGENT], <MoreSheetContent role="idea" onNavigate={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Suggested drafts" })).toHaveAttribute(
      "href",
      ROUTES.ROADMAP_SUGGESTED,
    );
    expect(screen.getByRole("link", { name: en.nav.items.userInterviews })).toBeInTheDocument();
  });

  it("calls the Builder agent tab by that name", () => {
    expect(en.roadmapV2Tools.tabs.agent).toBe("Builder agent");
  });
});
