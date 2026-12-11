import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Hub's shell (board K, IdeasPane, MenuMobile): the admin's own page top (breadcrumb, Serif
 * title, search and Tools), a left panel whose middle follows where you are, and the same panel as
 * a phone drawer.
 */
const api = vi.hoisted(() => ({
  count: { current: 0 },
  access: { current: { permissions: [] as string[], features: [] as string[] } },
}));

// Chunk 10c: the top-bar search and the activity log read the front door.
// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
vi.mock("../RecentChats", () => ({ RecentChats: () => <div data-testid="hub-recent-chats" /> }));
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
vi.mock("@pages/Roadmap/hooks/useRoadmapAccess", () => ({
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
vi.mock("../needs-you/NeedsQueue", () => ({ NeedsQueue: () => <div data-testid="mid-needs" /> }));
// The updates bell and toast (board F §2) have their own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdatesBell", () => ({ HubUpdatesBell: () => null, HubUpdateToast: () => null }));
vi.mock("../home/SinceAway", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/SinceAway")>()),
  useMissedUpdates: () => ({ missed: [] }),
}));
vi.mock("../roadmap/RoadmapList", () => ({ RoadmapList: () => <div data-testid="mid-list" /> }));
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

const panel = () => screen.getAllByTestId("hub-panel")[0];

/** Board E: open or collapsed is kept per person; with no one signed in (a test) it is "anon". */
const PANEL_KEY = "product-hub-panel-open:anon";
const openPanel = () => window.localStorage.setItem(PANEL_KEY, "true");
/** Board K: the panel starts open, so the rail needs someone who collapsed it before. */
const collapsedBefore = () => window.localStorage.setItem(PANEL_KEY, "false");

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
    // The page beside the panel and the panel scroll on their own, each a positioned box.
    const page = screen.getByTestId("hub-page");
    expect(page.className).toMatch(/(^| )relative( |$)/);
    expect(page.className).toMatch(/(^| )overflow-y-auto( |$)/);
    expect(page.className).toMatch(/(^| )min-h-0( |$)/);
    const column = screen.getByTestId("hub-panel-column");
    expect(column.className).toMatch(/(^| )relative( |$)/);
    expect(column.className).toMatch(/(^| )min-h-0( |$)/);
  });

  const trail = () =>
    within(screen.getByTestId("admin-breadcrumbs"))
      .getAllByRole("listitem")
      .map(li => li.textContent?.replace("›", ""));

  it("starts like other admin pages: the admin's breadcrumb, then a Serif title (board K)", () => {
    renderAt("/product-hub");
    const header = screen.getByTestId("product-hub-header");
    // The shell's own breadcrumb component, in the sidebar's words.
    expect(within(header).getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(trail()).toEqual(["Product", "Product Hub"]);
    // Revamp R1: the title names the page (Home here), not the Hub.
    const title = within(header).getByRole("heading", { level: 1, name: "Home" });
    // The admin hubs' h1 (28px, weight 400), in Serif inside the Hub's Plex Sans.
    expect(title.className).toMatch(/(^| )hub__title( |$)/);
    expect(title.className).toMatch(/(^| )font-serif( |$)/);
    // No description line (the board's wording is a placeholder), no tabs, no black bar.
    expect(header.querySelector("p")).toBeNull();
    expect(within(header).queryByRole("link")).toBeNull();
    expect(header.className).not.toMatch(/bg-gray-900/);
    expect(header.textContent).not.toMatch(/Coming soon/);
    // The search sits on the title row.
    expect(within(header).getByTestId("hub-search")).toBeTruthy();
  });

  it.each([
    ["/product-hub", [], "Home"],
    ["/product-hub/roadmap", [], "Roadmap"],
    ["/product-hub/roadmap/OPP-0001", ["Roadmap"], "OPP-0001"],
    ["/product-hub/needs-you", ["Needs you"], "Questions"],
    ["/product-hub/bugs", ["Needs you"], "Bugs"],
    ["/product-hub/settings", [], "Settings"],
  ])("on %s the trail adds %j and the title is %s (revamp R1)", (path, more, title) => {
    renderAt(path);
    expect(trail()).toEqual(["Product", "Product Hub", ...more]);
    expect(screen.getByTestId("hub-page-title").textContent).toBe(title);
  });

  it("says where the Roadmap is under its title, and nowhere else", () => {
    const { unmount } = renderAt("/product-hub/roadmap");
    expect(screen.getByTestId("product-hub-header").textContent).toContain(
      "Where every idea and Opportunity is now.",
    );
    unmount();
    renderAt("/product-hub");
    expect(screen.getByTestId("product-hub-header").querySelector("p")).toBeNull();
  });

  it("titles an idea by its own title, never by the last idea I opened (audit #10)", () => {
    const { unmount } = renderAt("/product-hub/ideas/i-1");
    expect(trail()).toEqual(["Product", "Product Hub", "Ideas"]);
    expect(screen.getByTestId("hub-page-title").textContent).toBe("Last idea I opened");
    // The Hub's crumb goes back to the Hub's home.
    expect(
      within(screen.getByTestId("admin-breadcrumbs"))
        .getByRole("link", { name: "Product Hub" })
        .getAttribute("href"),
    ).toBe("/product-hub");
    unmount();
    const opp = renderAt("/product-hub/roadmap/OPP-0001/documents/prd");
    expect(trail()).toEqual(["Product", "Product Hub", "Roadmap"]);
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

  it("has a white middle, like other admin pages (board K)", () => {
    renderAt("/product-hub");
    const hub = screen.getByTestId("product-hub");
    expect(hub.className).toMatch(/(^| )bg-white( |$)/);
    expect(hub.className).not.toMatch(/f4f4f4/);
  });

  // Revamp R1: the panel is the same on every page (Recent chats in the middle); only the lit
  // item changes. The Roadmap's list sits beside its pages until the board (R4) replaces it.
  it.each([
    ["/product-hub", "Home"],
    ["/product-hub/ideas/i-1", null],
    // Questions carries its count, a quiet 0 here.
    ["/product-hub/needs-you", "Questions0"],
    ["/product-hub/roadmap", "Roadmap"],
    ["/product-hub/roadmap/OPP-0001", "Roadmap"],
    ["/product-hub/roadmap/OPP-0001/documents/prd", "Roadmap"],
    ["/product-hub/settings", "Settings"],
  ])("on %s the panel lights %s", (path, lit) => {
    openPanel();
    renderAt(path);
    const p = panel();
    expect(within(p).getByTestId("hub-recent-chats")).toBeTruthy();
    expect(within(p).queryByTestId("mid-list")).toBeNull();
    expect(within(p).queryByTestId("mid-needs")).toBeNull();
    // The board (revamp R4a) has the page to itself; an Opportunity keeps its list beside it.
    if (path.startsWith("/product-hub/roadmap/"))
      expect(within(screen.getByTestId("hub-tool-list")).getByTestId("mid-list")).toBeTruthy();
    if (path === "/product-hub/roadmap") expect(screen.queryByTestId("hub-tool-list")).toBeNull();
    const current = within(p)
      .queryAllByRole("link")
      .filter(a => a.getAttribute("aria-current") === "page")
      .map(a => a.textContent);
    expect(current).toEqual(lit ? [lit] : []);
  });

  it("counts what waits on you beside Needs you, and shows nothing when it is zero", () => {
    openPanel();
    api.count.current = 2;
    const { unmount } = renderAt("/product-hub");
    expect(within(panel()).getByLabelText("2 waiting on you").textContent).toBe("2");
    unmount();
    api.count.current = 0;
    renderAt("/product-hub");
    expect(within(panel()).queryByLabelText(/waiting on you/)).toBeNull();
  });

  describe("the collapsible panel (board E)", () => {
    it("starts open on a first visit, with Home first and no name of its own (board K)", () => {
      renderAt("/product-hub");
      expect(screen.queryByTestId("hub-rail")).toBeNull();
      const p = panel();
      expect(within(p).getByTestId("hub-recent-chats")).toBeTruthy();
      expect(p.textContent).not.toContain("Product Hub");
      expect(within(p).getAllByRole("link")[0].textContent).toBe("Home");
      // ‹ keeps its place at the panel's top-right.
      expect(within(p).getByTestId("hub-panel-collapse")).toBeTruthy();
      expect(window.localStorage.getItem(PANEL_KEY)).toBeNull();
    });

    it("starts on the rail for someone who collapsed it before", () => {
      collapsedBefore();
      renderAt("/product-hub");
      expect(screen.getByTestId("hub-rail")).toBeTruthy();
      expect(screen.queryByTestId("hub-panel")).toBeNull();
    });

    it("shows the rail when collapsed: the panel's icons with names, the questions count, no list", () => {
      collapsedBefore();
      api.count.current = 4;
      renderAt("/product-hub");
      const rail = screen.getByTestId("hub-rail");
      expect(screen.queryByTestId("hub-panel")).toBeNull();
      expect(screen.getByTestId("hub-panel-column").className).toMatch(/(^| )w-14( |$)/);
      expect(within(rail).getByRole("button", { name: "Open the menu" })).toBeTruthy();
      expect(within(rail).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe(
        "page",
      );
      const needs = within(rail).getByRole("link", { name: "Questions, 4 waiting on you" });
      expect(needs.getAttribute("href")).toBe("/product-hub/needs-you");
      expect(needs.textContent).toBe("4");
      expect(within(rail).getByRole("link", { name: "Roadmap" }).getAttribute("href")).toBe(
        "/product-hub/roadmap",
      );
      expect(within(rail).getByRole("link", { name: "Settings" })).toBeTruthy();
      // The names show on hover too (aria-hidden: the label already says it).
      expect(rail.textContent).toContain("Roadmap");
      expect(screen.queryByTestId("mid-list")).toBeNull();
    });

    it("opens with ☰, pushing the page aside, and remembers it per person until collapsed", () => {
      collapsedBefore();
      const { unmount } = renderAt("/product-hub");
      fireEvent.click(screen.getByTestId("hub-rail-open"));
      expect(screen.queryByTestId("hub-rail")).toBeNull();
      expect(within(panel()).getByTestId("hub-recent-chats")).toBeTruthy();
      expect(screen.getByTestId("hub-panel-column").style.width).toBe("300px");
      expect(window.localStorage.getItem(PANEL_KEY)).toBe("true");
      unmount();

      // Another Hub page, another visit: still open.
      const again = renderAt("/product-hub/settings");
      expect(screen.getByTestId("hub-panel")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Collapse the menu" }));
      expect(screen.queryByTestId("hub-panel")).toBeNull();
      expect(screen.getByTestId("hub-rail")).toBeTruthy();
      expect(window.localStorage.getItem(PANEL_KEY)).toBe("false");
      again.unmount();
      renderAt("/product-hub");
      expect(screen.getByTestId("hub-rail")).toBeTruthy();
    });

    it("keeps each person's own choice", () => {
      window.localStorage.setItem("product-hub-panel-open:42", "false");
      renderAt("/product-hub");
      // Nobody is signed in here, so person 42's collapsed panel is not mine.
      expect(screen.queryByTestId("hub-rail")).toBeNull();
      expect(screen.getByTestId("hub-panel")).toBeTruthy();
    });

    it("goes to the Roadmap from the rail's Roadmap icon", () => {
      collapsedBefore();
      renderAt("/product-hub/needs-you");
      fireEvent.click(screen.getByRole("link", { name: "Roadmap" }));
      expect(screen.getByText("roadmap page")).toBeTruthy();
      expect(screen.getByTestId("hub-rail")).toBeTruthy();
    });
  });

  describe("the old Roadmap's tools", () => {
    const roadmapAccess = {
      permissions: ["view:admin:product-roadmap"],
      features: ["product_roadmap", "product_hub"],
    };

    // Owner, 12-10: back in the header's Tools menu; in the panel they took the lists' space.
    it("are in the header's Tools menu, each with a line on what it is, and not in the panel", () => {
      api.access.current = roadmapAccess;
      openPanel();
      renderAt("/product-hub");
      const header = screen.getByTestId("product-hub-header");
      fireEvent.click(within(header).getByRole("button", { name: /Tools/ }));
      const menu = within(header).getByRole("menu");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map(a => a.textContent),
        // Strategy, Manual and Updates are gated off in this suite (their own suites cover them).
      ).toEqual([
        "InterviewsUpload and read user-interview notes.",
        "Old Roadmap↗ (Opens outside the Hub)The Roadmap from before the Hub.",
      ]);
      expect(within(panel()).queryByText("Old Roadmap")).toBeNull();
    });

    it("are not shown without the old Roadmap", () => {
      api.access.current = { permissions: [], features: [] };
      renderAt("/product-hub");
      expect(
        within(screen.getByTestId("product-hub-header")).queryByRole("button", { name: /Tools/ }),
      ).toBeNull();
      fireEvent.click(screen.getByTestId("hub-menu-button"));
      expect(screen.queryByTestId("hub-drawer-tools")).toBeNull();
    });

    it("sit on the title row on desktop, and move into the drawer on a phone (board K §4)", () => {
      api.access.current = roadmapAccess;
      renderAt("/product-hub");
      const header = screen.getByTestId("product-hub-header");
      // Desktop only: the wrapper is hidden below md.
      const tools = within(header).getByRole("button", { name: /Tools/ });
      expect(tools.parentElement?.parentElement?.className).toMatch(/(^| )hidden md:block( |$)/);
      fireEvent.click(screen.getByTestId("hub-menu-button"));
      const inDrawer = within(screen.getByTestId("hub-drawer-tools"));
      expect(inDrawer.getByRole("link", { name: /Old Roadmap/ }).getAttribute("href")).toBe(
        "/roadmap",
      );
      expect(inDrawer.queryByRole("link", { name: /Strategy/ })).toBeNull();
    });
  });

  it("opens the panel as a drawer from the menu button, and closes it on Escape or outside", () => {
    api.count.current = 1;
    renderAt("/product-hub");
    const menu = screen.getByTestId("hub-menu-button");
    expect(menu.getAttribute("aria-label")).toContain("Something is waiting on you");
    // Board K §4: a small "Menu" button on the title row, not a second bar's ☰ (phone only).
    expect(menu.textContent).toBe("Menu");
    expect(menu.className).toMatch(/(^| )md:hidden( |$)/);
    expect(screen.getByTestId("product-hub-header").contains(menu)).toBe(true);
    expect(screen.queryByTestId("hub-drawer")).toBeNull();

    fireEvent.click(menu);
    const drawer = screen.getByTestId("hub-drawer");
    expect(within(drawer).getByRole("dialog", { name: "Product Hub" })).toBeTruthy();
    expect(within(drawer).getByTestId("hub-panel")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("hub-drawer")).toBeNull();

    fireEvent.click(menu);
    // The dimmed page behind the drawer is the first "Close the menu" control.
    fireEvent.click(screen.getAllByRole("button", { name: "Close the menu" })[0]);
    expect(screen.queryByTestId("hub-drawer")).toBeNull();
  });

  it("opens the search under the title from the phone's search button", () => {
    renderAt("/product-hub");
    const button = screen.getByRole("button", { name: "Search the Hub" });
    expect(screen.queryByTestId("hub-search-phone")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const field = within(screen.getByTestId("hub-search-phone")).getByRole("combobox");
    expect(document.activeElement).toBe(field);
  });
});
