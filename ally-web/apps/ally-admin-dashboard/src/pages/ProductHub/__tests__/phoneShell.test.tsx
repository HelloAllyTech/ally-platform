import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Hub's shell on a phone (12-18, owner: "it still looks like the web version trimmed"): one
 * app bar (back, the page's name, Menu) instead of the trail and a tab row that scrolled sideways;
 * Menu opens the sections and Recent chats as a drawer.
 */
const api = vi.hoisted(() => ({
  count: { current: 0 },
  access: { current: { permissions: [] as string[], features: [] as string[] } },
}));

// Chunk 10c: the top-bar search and the activity log read the front door.
// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
// The badge's shared count reads what waits; here the server's count stands for it.
vi.mock("../settings/access", () => ({ useSeesSettings: () => true }));
vi.mock("../needs-you/useDecisionsTotal", () => ({
  useDecisionsTotal: (n: number) => n,
  usePrdWaitingCount: () => 1,
}));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../RecentChats", () => ({
  RecentChats: () => <div data-testid="hub-recent-chats" />,
  RecentChatsRail: () => <aside data-testid="hub-recent-rail" />,
}));
vi.mock("@api/productHubFrontDoor", () => ({
  useSearchHubQuery: () => ({
    data: { query: "", results: [] },
    isFetching: false,
    isError: false,
  }),
  useGetHubIdeaActivityQuery: () => ({ data: { items: [] }, isLoading: false, isError: false }),
  useGetHubOpportunityActivityQuery: () => ({
    data: { items: [] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@api/productHubIdeas", () => ({
  // Like RTK: once skipped, `data` still holds the last idea; only `currentData` is cleared.
  useGetHubIdeaQuery: (_id: string, o: { skip?: boolean }) => {
    const last = { idea: { title: "Last idea I opened" } };
    return { data: last, currentData: o?.skip ? undefined : last };
  },
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouCountQuery: () => ({ data: { count: api.count.current } }),
}));
vi.mock("@pages/Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => api.access.current,
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: {
    PRODUCT_HUB: "/product-hub",
    ROADMAP: "/roadmap",
    ROADMAP_STRATEGY: "/roadmap/strategy",
  },
}));
// The panel's middles and the pages have their own suites; here they only say who they are.
// The update toast (board F §2) has its own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdateToast", () => ({ HubUpdateToast: () => null }));
vi.mock("../home/SinceAway", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/SinceAway")>()),
  useMissedUpdates: () => ({ missed: [] }),
}));
// Bugs in the panel (chunk 10l) has its own suite (bugs.test.tsx).
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../home/HubHome", () => ({ HubHome: () => <p>home page</p> }));
vi.mock("../home/IdeaPage", () => ({ IdeaPage: () => <p>idea page</p> }));
vi.mock("../needs-you/NeedsYouPage", () => ({ NeedsYouPage: () => <p>needs page</p> }));
vi.mock("../roadmap/RoadmapBoard", () => ({ RoadmapBoard: () => <p>roadmap page</p> }));
vi.mock("../roadmap/OpportunityPage", () => ({ OpportunityPage: () => <p>opp page</p> }));
vi.mock("../roadmap/DocumentPage", () => ({ DocumentPage: () => <p>doc page</p> }));
vi.mock("../settings/HubSettings", () => ({ HubSettings: () => <p>settings page</p> }));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  // Strategy's own gates are tested in strategy.test.tsx; here the panel has no Strategy cell.
  useHubStrategy: () => ({ see: false, known: true, isOwner: false, views: ["strategy"] }),
}));

const { ProductHub } = await import("../ProductHub");

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/*" element={<ProductHub />} />
      </Routes>
    </MemoryRouter>,
  );

const phoneMatchMedia = (query: string) => ({
  matches: query === "(max-width: 767px)",
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
});

let desktopMatchMedia: typeof window.matchMedia;

beforeEach(() => {
  api.count.current = 0;
  api.access.current = { permissions: [], features: [] };
  window.localStorage.clear();
  desktopMatchMedia = window.matchMedia;
  window.matchMedia = phoneMatchMedia as unknown as typeof window.matchMedia;
});

afterEach(() => {
  window.matchMedia = desktopMatchMedia;
});

describe("Product Hub shell on a phone", () => {
  it("shows one app bar and no tab row or trail that could scroll sideways", () => {
    renderAt("/product-hub/roadmap/OPP-0045");
    expect(screen.queryByTestId("hub-tabs")).toBeNull();
    expect(screen.queryByRole("navigation", { name: /breadcrumb/i })).toBeNull();
    expect(screen.getByTestId("hub-phone-title").textContent).toBe("OPP-0045");
    const back = screen.getByTestId("hub-phone-back");
    expect(back.getAttribute("aria-label")).toBe("Back to Roadmap");
    expect(back.getAttribute("href")).toBe("/product-hub/roadmap");
  });

  it("goes back from a PRD's PRD to the PRD", () => {
    renderAt("/product-hub/roadmap/OPP-0045/prd");
    const back = screen.getByTestId("hub-phone-back");
    expect(back.getAttribute("aria-label")).toBe("Back to OPP-0045");
    expect(back.getAttribute("href")).toBe("/product-hub/roadmap/OPP-0045");
  });

  it("has no back arrow on a section's own page", () => {
    renderAt("/product-hub/roadmap");
    expect(screen.queryByTestId("hub-phone-back")).toBeNull();
    expect(screen.getByTestId("hub-phone-title").textContent).toBe("Roadmap");
  });

  it("opens the sections, with what waits on you, from Menu; a section closes it", () => {
    api.count.current = 3;
    renderAt("/product-hub/roadmap");
    const menu = screen.getByTestId("hub-menu-button");
    expect(menu.textContent).toContain("3");
    fireEvent.click(menu);
    const sections = screen.getByTestId("hub-sections");
    expect(
      within(sections)
        .getAllByRole("link")
        .map(l => l.textContent),
    ).toEqual(["Ideas", "Decisions3", "Roadmap", "Settings"]);
    expect(within(sections).getByTestId("hub-section-roadmap").getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByTestId("hub-recent-chats")).toBeTruthy();
    fireEvent.click(within(sections).getByTestId("hub-section-settings"));
    expect(screen.queryByTestId("hub-drawer")).toBeNull();
    expect(screen.getByText("settings page")).toBeTruthy();
  });
});
