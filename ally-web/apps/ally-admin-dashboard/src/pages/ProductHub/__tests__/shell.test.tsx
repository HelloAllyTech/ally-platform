import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Hub's shell (12-15, canvas "Product Hub · design"): the admin's own trail ending in the page,
 * the Hub's tabs straight under it (no title row, search or Tools: the search is on the Roadmap,
 * the tools are Settings tabs), Recent chats beside the page, and Recent chats as a phone drawer.
 */
const api = vi.hoisted(() => ({
  count: { current: 0 },
  access: { current: { permissions: [] as string[], features: [] as string[] } },
}));

// Chunk 10c: the top-bar search and the activity log read the front door.
// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
// The badge's shared count reads what waits; here the server's count stands for it.
vi.mock("../settings/access", () => ({
  useSeesSettings: () => true,
  useLooksAfterSettings: () => ({ mine: true, known: true, failed: false, retry: () => undefined }),
  useSettingsTools: () => [],
  useSettingsHome: () => ({ home: "/product-hub/settings/people", known: true }),
}));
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
  useBugsView: () => ({ allowed: false, rows: [], findings: [] }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../needs-you/PrdsPage", () => ({ PrdsPage: () => <p>PRDs page</p> }));
vi.mock("../home/HubHome", () => ({ HubHome: () => <p>home page</p> }));
vi.mock("../home/IdeaPage", () => ({ IdeaPage: () => <p>idea page</p> }));
vi.mock("../needs-you/DecisionStream", () => ({
  DecisionStream: ({ whenEmpty }: { whenEmpty: React.ReactNode }) => <>{whenEmpty}</>,
}));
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

const tabs = () => screen.getByTestId("hub-tabs");

beforeEach(() => {
  api.count.current = 0;
  api.access.current = { permissions: [], features: [] };
  window.localStorage.clear();
});

describe("Product Hub shell", () => {
  it("fills the viewport exactly: nothing inside it can make the admin page scroll (12-10)", () => {
    // jsdom has no layout, so check the classes. The bug: screen-reader-only text (absolute) in the
    // Hub's own scrollers was positioned against the admin shell's scroll area, so a long chat
    // stretched that area and the whole page scrolled into white space under the Hub.
    renderAt("/product-hub/ideas/i-1");
    const hub = screen.getByTestId("product-hub");
    expect(hub.className).toMatch(/(^| )h-full( |$)/);
    expect(hub.className).toMatch(/(^| )overflow-hidden( |$)/);
    expect(hub.className).toMatch(/(^| )relative( |$)/);
    // The page under the tabs scrolls on its own, a positioned box; Recent chats is beside it.
    const page = screen.getByTestId("hub-page");
    expect(page.className).toMatch(/(^| )relative( |$)/);
    expect(page.className).toMatch(/(^| )overflow-y-auto( |$)/);
    expect(page.className).toMatch(/(^| )min-h-0( |$)/);
    expect(page.nextElementSibling).toBe(screen.getByTestId("hub-recent-rail"));
  });

  const trail = () =>
    within(screen.getByTestId("admin-breadcrumbs"))
      .getAllByRole("listitem")
      .map(li => li.textContent?.replace("›", ""));

  it("starts like other admin pages: the admin's trail, then the tabs; no title row (12-15)", () => {
    renderAt("/product-hub");
    const header = screen.getByTestId("product-hub-header");
    // The shell's own breadcrumb component, in the sidebar's words.
    expect(within(header).getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(trail()).toEqual(["Product", "Product Hub"]);
    // The page's name is still the h1, for screen readers; the trail shows it on screen.
    const title = within(header).getByRole("heading", { level: 1, name: "Product Hub" });
    expect(title.className).toMatch(/(^| )sr-only( |$)/);
    // No description line, no search, no Tools, no black bar.
    expect(header.querySelector("p")).toBeNull();
    expect(within(header).queryByTestId("hub-search")).toBeNull();
    expect(within(header).queryByRole("button", { name: /Tools|Search/ })).toBeNull();
    expect(header.className).not.toMatch(/bg-gray-900/);
    expect(header.textContent).not.toMatch(/Coming soon/);
  });

  it.each([
    ["/product-hub", [], "Product Hub"],
    ["/product-hub/roadmap", ["Roadmap"], "Roadmap"],
    ["/product-hub/roadmap/OPP-0001", ["Roadmap", "OPP-0001"], "OPP-0001"],
    ["/product-hub/needs-you", ["Decisions", "Questions"], "Questions"],
    ["/product-hub/needs-you/prds", ["Decisions", "PRDs"], "PRDs"],
    ["/product-hub/bugs", ["Settings", "Bugs"], "Bugs"],
    ["/product-hub/settings", ["Settings"], "Settings"],
  ])("on %s the trail adds %j and the title is %s (12-15)", (path, more, title) => {
    renderAt(path);
    expect(trail()).toEqual(["Product", "Product Hub", ...more]);
    expect(screen.getByTestId("hub-page-title").textContent).toBe(title);
  });

  it("has no line under the title on any page (12-15: the title row is gone)", () => {
    const { unmount } = renderAt("/product-hub/roadmap");
    expect(screen.getByTestId("product-hub-header").querySelector("p")).toBeNull();
    unmount();
    renderAt("/product-hub");
    expect(screen.getByTestId("product-hub-header").querySelector("p")).toBeNull();
  });

  it("titles an idea by its own title, never by the last idea I opened (audit #10)", () => {
    const { unmount } = renderAt("/product-hub/ideas/i-1");
    expect(trail()).toEqual(["Product", "Product Hub", "Ideas", "Last idea I opened"]);
    expect(screen.getByTestId("hub-page-title").textContent).toBe("Last idea I opened");
    // The Hub's crumb goes back to the Hub's home.
    expect(
      within(screen.getByTestId("admin-breadcrumbs"))
        .getByRole("link", { name: "Product Hub" })
        .getAttribute("href"),
    ).toBe("/product-hub");
    unmount();
    const opp = renderAt("/product-hub/roadmap/OPP-0001/documents/prd");
    expect(trail()).toEqual(["Product", "Product Hub", "Roadmap", "OPP-0001"]);
    expect(screen.getByTestId("hub-page-title").textContent).toBe("OPP-0001");
    opp.unmount();
    renderAt("/product-hub/needs-you");
    expect(screen.getByTestId("product-hub-header").textContent).not.toContain("Last idea");
  });

  it("cuts a long idea title short in the trail", async () => {
    const { crumbTitle } = await import("../HubHeader");
    expect(crumbTitle("Short")).toBe("Short");
    const long = crumbTitle("A".repeat(80));
    expect(long).toHaveLength(48);
    expect(long.endsWith("…")).toBe(true);
  });

  it("has the design system's paper middle for everyone, not the old grey (board K)", () => {
    renderAt("/product-hub");
    const hub = screen.getByTestId("product-hub");
    expect(hub.className).toMatch(/(^| )bg-ds-paper( |$)/);
    expect(hub.className).not.toMatch(/(^| )bg-white( |$)/);
    expect(hub.className).not.toMatch(/f4f4f4/);
  });

  // 12-15 (owner): the sections are tabs under the title; only the lit tab changes. Needs you's
  // lists are a second row on its page, Questions lit on the page itself.
  it.each([
    ["/product-hub", ["Ideas"]],
    ["/product-hub/ideas/i-1", ["Ideas"]],
    ["/product-hub/needs-you", ["Decisions", "Questions"]],
    ["/product-hub/roadmap", ["Roadmap"]],
    ["/product-hub/roadmap/OPP-0001", ["Roadmap"]],
    ["/product-hub/roadmap/OPP-0001/documents/prd", ["Roadmap"]],
    ["/product-hub/settings", ["Settings"]],
  ])("on %s the tabs light %s", (path, lit) => {
    renderAt(path);
    // The board (revamp R4a) and an Opportunity's pages have the page to themselves (no old list).
    if (path.startsWith("/product-hub/roadmap"))
      expect(screen.queryByTestId("hub-tool-list")).toBeNull();
    const current = within(tabs())
      .queryAllByRole("link")
      .filter(a => a.getAttribute("aria-current") === "page")
      .map(a => a.textContent);
    expect(current).toEqual(lit);
    // 12-30: Decisions has two places, PRDs and Questions, in a second row.
    expect(!!screen.queryByTestId("hub-needs-tabs")).toBe(lit.includes("Decisions"));
  });

  it("counts what waits on you beside Needs you, and shows nothing when it is zero", () => {
    api.count.current = 2;
    const { unmount } = renderAt("/product-hub");
    expect(within(tabs()).getByLabelText("2 waiting on you").textContent).toBe("2");
    unmount();
    api.count.current = 0;
    renderAt("/product-hub");
    expect(within(tabs()).queryByLabelText(/waiting on you/)).toBeNull();
  });

  describe("the tab bar and Recent chats (12-15)", () => {
    it("is Ideas, Decisions, Roadmap, then Settings at the right end; no left panel", () => {
      renderAt("/product-hub");
      expect(
        within(tabs())
          .getAllByRole("link")
          .map(a => a.textContent),
      ).toEqual(["Ideas", "Decisions", "Roadmap", "Settings"]);
      expect(tabs().querySelector("nav")?.className).toMatch(/(^| )overflow-x-auto( |$)/);
      expect(screen.queryByTestId("hub-panel")).toBeNull();
      expect(screen.queryByTestId("hub-rail")).toBeNull();
    });

    it("keeps Recent chats beside every page", () => {
      for (const path of ["/product-hub", "/product-hub/roadmap", "/product-hub/settings"]) {
        const { unmount } = renderAt(path);
        expect(screen.getByTestId("hub-recent-rail")).toBeTruthy();
        unmount();
      }
    });

    it("goes to the Roadmap from its tab", () => {
      renderAt("/product-hub/needs-you");
      fireEvent.click(within(tabs()).getByRole("link", { name: "Roadmap" }));
      expect(screen.getByText("roadmap page")).toBeTruthy();
    });
  });

  describe("the tools (12-15: Settings tabs, not a Tools menu)", () => {
    it("have no Tools button in the header and no Tools list in the phone drawer", () => {
      api.access.current = {
        permissions: ["view:admin:product-roadmap"],
        features: ["product_roadmap", "product_hub"],
      };
      renderAt("/product-hub");
      const header = screen.getByTestId("product-hub-header");
      expect(within(header).queryByRole("button", { name: /Tools/ })).toBeNull();
      expect(screen.queryByTestId("hub-tools")).toBeNull();
      fireEvent.click(screen.getByTestId("hub-menu-button"));
      expect(screen.queryByTestId("hub-drawer-tools")).toBeNull();
      expect(within(tabs()).queryByText("Old Roadmap")).toBeNull();
    });
  });

  it("opens Recent chats as a drawer from the menu button, and closes it on Escape or outside", () => {
    api.count.current = 1;
    renderAt("/product-hub");
    const menu = screen.getByTestId("hub-menu-button");
    expect(menu.getAttribute("aria-label")).toContain("Something is waiting on you");
    // A small "Menu" button beside the trail, not a second bar's ☰ (phone only).
    expect(menu.textContent).toBe("Menu");
    expect(menu.parentElement?.parentElement?.className).toMatch(/(^| )md:hidden( |$)/);
    expect(screen.getByTestId("product-hub-header").contains(menu)).toBe(true);
    expect(screen.queryByTestId("hub-drawer")).toBeNull();

    fireEvent.click(menu);
    const drawer = screen.getByTestId("hub-drawer");
    expect(within(drawer).getByRole("dialog", { name: "Product Hub" })).toBeTruthy();
    expect(within(drawer).getByTestId("hub-recent-chats")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("hub-drawer")).toBeNull();

    fireEvent.click(menu);
    // The dimmed page behind the drawer is the first "Close the menu" control.
    fireEvent.click(screen.getAllByRole("button", { name: "Close the menu" })[0]);
    expect(screen.queryByTestId("hub-drawer")).toBeNull();
  });
});
