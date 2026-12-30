import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, Permissions, ROUTES, en } from "@constants";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // US-40: the Needs you count on the Queue tab.
  useGetRoadmapNeedsYouQuery: () => ({ data: { count: 2, items: [], agents: [], unread: 0 } }),
  useGetPmAgentFeedStateQuery: () => ({ data: { queue: { open: 3, needsYou: 1 } } }),
  // The Queue's tab order (QueueTabRow): no saved order, so the default one.
  useGetUserPreferencesQuery: () => ({ data: undefined }),
  useUpdateUserPreferencesMutation: () => [vi.fn(), { isLoading: false }],
}));

import { QueueTabRow } from "../components/QueueLeadTabs";
import { MoreSheetContent } from "../../Builder/roadmap/components/RoadmapAreaNav";
import { RoadmapTopNav, tabFor } from "../../Builder/roadmap/components/RoadmapTopNav";

import { oldRoadmapTakeover } from "@utils";
import { oldRoadmapClosed } from "@utils/hubTakeover";

// The old Roadmap as it was before it closed (2026-12-30): kept until its pages are deleted.
beforeEach(() => {
  oldRoadmapClosed.on = false;
});
afterEach(() => {
  oldRoadmapClosed.on = true;
});

// These cover the cut-over, when the old Roadmap hands these pages to the Hub (hubTakeover.ts).
beforeAll(() => {
  oldRoadmapTakeover.on = true;
});
afterAll(() => {
  oldRoadmapTakeover.on = false;
});

const withStore = (
  features: string[],
  node: React.ReactNode,
  path = "/roadmap",
  permissions: string[] = [],
) => {
  const store = configureStore({
    reducer: { user: () => ({ features, permissions }) },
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
    // My drafts is the Queue's first tab now, not a top tab: the Queue stays underlined.
    [ROUTES.ROADMAP_DRAFTS, "queue"],
    // Prioritize (the route is still /roadmap/voting) is the Queue row's second tab, a page of its own: the Queue stays underlined too.
    [ROUTES.ROADMAP_VOTING, "queue"],
    // The PM Agent's page, opened from the ⋯ menu, has a tab while you are on it.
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

  it("has no Suggested drafts tab anywhere: My drafts is the Queue row's only fixed tab", () => {
    withStore(
      [FeatureToggleKey.PM_AGENT],
      <>
        <RoadmapTopNav phone={false} />
        <QueueTabRow active="drafts" scroll={false} />
      </>,
      ROUTES.ROADMAP_DRAFTS,
    );
    expect(screen.queryByRole("link", { name: /Suggested drafts|PM Agent/ })).toBeNull();
    const row = within(screen.getByRole("list", { name: en.roadmapV2.viewsLabel }))
      .getAllByRole("button")
      .map(b => b.textContent?.replace(/\d+$/, "").trim());
    // Drafts, the stage tabs in order, then All and My To Do closing the row.
    expect(row).toEqual([
      en.roadmapV2.drafts.tab,
      "To build",
      "Building",
      "Released",
      "Not pursuing",
      "Archived",
      "All",
      "My To Do",
    ]);
    expect(screen.getByRole("button", { name: en.roadmapV2.drafts.tab })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("puts Prioritize second, right after Drafts, only for people who can vote", () => {
    const rowLabels = () =>
      within(screen.getByRole("list", { name: en.roadmapV2.viewsLabel }))
        .getAllByRole("button")
        .map(b => b.textContent?.replace(/\d+$/, "").trim());

    const { unmount } = withStore(
      [],
      <QueueTabRow active="drafts" scroll={false} />,
      ROUTES.ROADMAP_DRAFTS,
      [Permissions.VOTE_PRODUCT_ROADMAP],
    );
    expect(rowLabels().slice(0, 3)).toEqual([
      en.roadmapV2.drafts.tab,
      en.roadmapVoting.tab,
      "To build",
    ]);
    expect(en.roadmapVoting.tab).toBe("Prioritize");
    expect(rowLabels().slice(-2)).toEqual(["All", "My To Do"]);
    unmount();

    withStore([], <QueueTabRow active="drafts" scroll={false} />, ROUTES.ROADMAP_DRAFTS, [
      Permissions.VIEW_PRODUCT_ROADMAP,
    ]);
    expect(rowLabels().slice(0, 2)).toEqual([en.roadmapV2.drafts.tab, "To build"]);
    expect(screen.queryByRole("button", { name: en.roadmapVoting.tab })).toBeNull();
  });

  it("shows a PM Agent tab only while on the PM Agent page", () => {
    withStore(
      [FeatureToggleKey.PM_AGENT],
      <RoadmapTopNav phone={false} />,
      ROUTES.ROADMAP_SUGGESTED,
    );
    expect(screen.getByRole("link", { name: en.pmAgent.tabLabel })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("keeps the tabs in their own sideways strip, with the ⋯ menu outside it and no Drafts tab", () => {
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.ROADMAP);
    const strip = screen.getByTestId("roadmap-top-tabs");
    expect(strip).toContainElement(
      screen.getByRole("link", { name: new RegExp(`^${en.roadmapV2.mobile.queue}`) }),
    );
    // User Interviews is in the ⋯ menu now; it takes a tab only while you are on its page.
    expect(screen.queryByRole("link", { name: en.nav.items.userInterviews })).toBeNull();
    // The menu stays reachable however far the strip is scrolled.
    expect(strip).not.toContainElement(
      screen.getByRole("button", { name: en.roadmapV2Tools.tabs.moreTitle }),
    );
    // My drafts is the Queue's first tab now, not a top tab.
    expect(screen.queryByRole("link", { name: en.roadmapV2.mobile.drafts })).toBeNull();
  });

  it("turns a vertical mouse wheel into sideways scrolling, only while the tabs overflow", () => {
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.ROADMAP);
    const strip = screen.getByTestId("roadmap-top-tabs");
    const size = (scrollWidth: number, clientWidth: number) => {
      Object.defineProperty(strip, "scrollWidth", { configurable: true, value: scrollWidth });
      Object.defineProperty(strip, "clientWidth", { configurable: true, value: clientWidth });
    };
    size(500, 500);
    strip.dispatchEvent(new WheelEvent("wheel", { deltaY: 80, bubbles: true, cancelable: true }));
    expect(strip.scrollLeft).toBe(0);
    size(800, 500);
    const wheel = new WheelEvent("wheel", { deltaY: 80, bubbles: true, cancelable: true });
    strip.dispatchEvent(wheel);
    expect(strip.scrollLeft).toBe(80);
    expect(wheel.defaultPrevented).toBe(true);
  });

  it("has no PM Agent tab on other pages", () => {
    withStore([FeatureToggleKey.PM_AGENT], <RoadmapTopNav phone={false} />);
    expect(screen.queryByRole("link", { name: en.pmAgent.tabLabel })).toBeNull();
  });

  it("puts the PM Agent page and User Interviews in the phone's More sheet", () => {
    withStore([FeatureToggleKey.PM_AGENT], <MoreSheetContent role="idea" onNavigate={vi.fn()} />);
    expect(screen.getByRole("link", { name: "PM Agent" })).toHaveAttribute(
      "href",
      ROUTES.ROADMAP_SUGGESTED,
    );
    expect(screen.getByRole("link", { name: en.nav.items.userInterviews })).toBeInTheDocument();
  });

  describe("the Product updates tab (chunk 10k)", () => {
    const updatesTab = () =>
      screen.queryByRole("link", { name: en.nav.items.productUpdates ?? "Product updates" });

    it("is there, unchanged, for blog editors with the product_updates toggle", () => {
      withStore([FeatureToggleKey.PRODUCT_UPDATES], <RoadmapTopNav phone={false} />, "/roadmap", [
        Permissions.EDIT_BLOG,
      ]);
      expect(updatesTab()).toHaveAttribute("href", ROUTES.PRODUCT_UPDATES);
    });

    it("needs both the permission and the toggle, as before", () => {
      withStore([FeatureToggleKey.PRODUCT_UPDATES], <RoadmapTopNav phone={false} />);
      expect(updatesTab()).toBeNull();
    });

    it("leaves for a Product Hub holder, who has Updates in the Hub", () => {
      withStore(
        [FeatureToggleKey.PRODUCT_UPDATES, FeatureToggleKey.PRODUCT_HUB],
        <RoadmapTopNav phone={false} />,
        "/roadmap",
        [Permissions.EDIT_BLOG],
      );
      expect(updatesTab()).toBeNull();
    });
  });

  it("calls the Builder agent tab by that name", () => {
    expect(en.roadmapV2Tools.tabs.agent).toBe("Builder agent");
  });
});

describe("Bugs moved into the Product Hub (chunk 10l)", () => {
  const bugsTab = () => screen.queryByRole("link", { name: en.roadmapV2.mobile.bugs });

  it("keeps the Bugs tab for everyone without the Product Hub toggle", () => {
    withStore([FeatureToggleKey.PRODUCT_ROADMAP], <RoadmapTopNav phone={false} />);
    expect(bugsTab()).toBeTruthy();
  });

  it("hides the Bugs tab from Product Hub holders", () => {
    withStore(
      [FeatureToggleKey.PRODUCT_ROADMAP, FeatureToggleKey.PRODUCT_HUB],
      <RoadmapTopNav phone={false} />,
    );
    expect(bugsTab()).toBeNull();
  });
});

describe("once the old Roadmap closed (12-30)", () => {
  it("has no Queue tab and no Needs you count", () => {
    oldRoadmapClosed.on = true;
    withStore([], <RoadmapTopNav phone={false} />, ROUTES.USER_INTERVIEWS);
    expect(
      screen.queryByRole("link", { name: new RegExp(`^${en.roadmapV2.mobile.queue}`) }),
    ).toBeNull();
    expect(screen.queryByLabelText(en.roadmapV2.mobile.forYouBadge(2))).toBeNull();
  });
});
