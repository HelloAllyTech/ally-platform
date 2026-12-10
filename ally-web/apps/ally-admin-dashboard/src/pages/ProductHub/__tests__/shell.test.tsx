import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Hub's shell (canvas: HubNav with no tabs, IdeasPane, MenuMobile): a top bar with the name and
 * Tools only, a left panel whose middle follows where you are, and the same panel as a phone drawer.
 */
const api = vi.hoisted(() => ({
  count: { current: 0 },
  access: { current: { permissions: [] as string[], features: [] as string[] } },
}));

// Chunk 10c: the top-bar search and the activity log read the front door.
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
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
// The panel's middles and the pages have their own suites; here they only say who they are.
vi.mock("../needs-you/NeedsQueue", () => ({ NeedsQueue: () => <div data-testid="mid-needs" /> }));
// The updates bell and toast (board F §2) have their own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdatesBell", () => ({ HubUpdatesBell: () => null, HubUpdateToast: () => null }));
vi.mock("../roadmap/RoadmapList", () => ({ RoadmapList: () => <div data-testid="mid-list" /> }));
// Bugs in the panel (chunk 10l) has its own suite (bugs.test.tsx).
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../home/HubHome", () => ({ HubHome: () => <p>home page</p> }));
vi.mock("../home/IdeaPage", () => ({ IdeaPage: () => <p>idea page</p> }));
vi.mock("../needs-you/NeedsYouPage", () => ({ NeedsYouPage: () => <p>needs page</p> }));
vi.mock("../roadmap/RoadmapPage", () => ({ RoadmapPage: () => <p>roadmap page</p> }));
vi.mock("../roadmap/OpportunityPage", () => ({ OpportunityPage: () => <p>opp page</p> }));
vi.mock("../roadmap/DocumentPage", () => ({ DocumentPage: () => <p>doc page</p> }));
vi.mock("../settings/HubSettings", () => ({ HubSettings: () => <p>settings page</p> }));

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

  it("has no tabs in the top bar, and offers no search box it can't use", () => {
    renderAt("/product-hub");
    const header = screen.getByTestId("product-hub-header");
    expect(header.textContent).toContain("Product Hub");
    expect(within(header).queryByRole("link")).toBeNull();
    // The phone bar names the page instead (shown below md).
    expect(within(header).getByTestId("hub-phone-title").textContent).toBe("New idea");
    expect(within(header).queryByRole("searchbox")).toBeNull();
    expect(header.textContent).not.toMatch(/Coming soon/);
  });

  it("names the page in the phone bar, never the last idea I opened (audit #10)", () => {
    const { unmount } = renderAt("/product-hub/ideas/i-1");
    expect(screen.getByTestId("hub-phone-title").textContent).toBe("Last idea I opened");
    unmount();
    renderAt("/product-hub/needs-you");
    expect(screen.getByTestId("hub-phone-title").textContent).toBe("Needs you");
  });

  it.each([
    ["/product-hub", "mid-list", "New idea"],
    ["/product-hub/ideas/i-1", "mid-list", null],
    ["/product-hub/needs-you", "mid-needs", "Needs you"],
    // The Roadmap is the list itself now: no button for it, nothing lit.
    ["/product-hub/roadmap", "mid-list", null],
    ["/product-hub/roadmap/OPP-0001", "mid-list", null],
    ["/product-hub/roadmap/OPP-0001/documents/prd", "mid-list", null],
    ["/product-hub/settings", "mid-list", "Settings"],
  ])("on %s the panel shows %s and lights %s", (path, middle, lit) => {
    openPanel();
    renderAt(path);
    const p = panel();
    expect(within(p).getByTestId(middle)).toBeTruthy();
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
    it("starts collapsed to the rail: icons with names, Needs you's count, no list", () => {
      api.count.current = 4;
      renderAt("/product-hub");
      const rail = screen.getByTestId("hub-rail");
      expect(screen.queryByTestId("hub-panel")).toBeNull();
      expect(screen.getByTestId("hub-panel-column").className).toMatch(/(^| )w-14( |$)/);
      expect(within(rail).getByRole("button", { name: "Open the menu" })).toBeTruthy();
      expect(
        within(rail).getByRole("link", { name: "New idea" }).getAttribute("aria-current"),
      ).toBe("page");
      const needs = within(rail).getByRole("link", { name: "Needs you, 4 waiting on you" });
      expect(needs.getAttribute("href")).toBe("/product-hub/needs-you");
      expect(needs.textContent).toBe("4");
      expect(within(rail).getByRole("button", { name: "Roadmap" })).toBeTruthy();
      expect(within(rail).getByRole("link", { name: "Settings" })).toBeTruthy();
      // The names show on hover too (aria-hidden: the label already says it).
      expect(rail.textContent).toContain("Roadmap · opens the list");
    });

    it("opens with ☰, pushing the page aside, and remembers it per person until collapsed", () => {
      const { unmount } = renderAt("/product-hub");
      fireEvent.click(screen.getByTestId("hub-rail-open"));
      expect(screen.queryByTestId("hub-rail")).toBeNull();
      expect(within(panel()).getByTestId("mid-list")).toBeTruthy();
      expect(screen.getByTestId("hub-panel-column").className).toMatch(/w-\[300px\]/);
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
      window.localStorage.setItem("product-hub-panel-open:42", "true");
      renderAt("/product-hub");
      // Nobody is signed in here, so person 42's open panel is not mine.
      expect(screen.getByTestId("hub-rail")).toBeTruthy();
    });

    it("opens the panel straight to the Roadmap list from the Roadmap icon, even on Needs you", () => {
      renderAt("/product-hub/needs-you");
      fireEvent.click(screen.getByRole("button", { name: "Roadmap" }));
      expect(within(panel()).getByTestId("mid-list")).toBeTruthy();
      expect(within(panel()).queryByTestId("mid-needs")).toBeNull();
      // Collapsed and opened again with ☰: Needs you's own middle is back.
      fireEvent.click(screen.getByRole("button", { name: "Collapse the menu" }));
      fireEvent.click(screen.getByTestId("hub-rail-open"));
      expect(within(panel()).getByTestId("mid-needs")).toBeTruthy();
    });
  });

  describe("the old Roadmap's tools (board F §6)", () => {
    const roadmapAccess = {
      permissions: ["view:admin:product-roadmap"],
      features: ["product_roadmap", "product_hub"],
    };

    it("are gone from the header and sit in the open panel above Settings, marked as leaving", () => {
      api.access.current = roadmapAccess;
      openPanel();
      renderAt("/product-hub");
      const header = screen.getByTestId("product-hub-header");
      expect(header.textContent).not.toMatch(/Tools/);
      const group = within(panel()).getByTestId("hub-old-roadmap-tools");
      expect(within(group).getByRole("heading", { name: "Old Roadmap tools" })).toBeTruthy();
      expect(
        within(group)
          .getAllByRole("link")
          .map(a => a.textContent),
      ).toEqual(["Old Roadmap↗", "Strategy↗"]);
      expect(group.textContent).toContain("These open outside the Hub.");
      // Above Settings.
      const settings = within(panel()).getByRole("link", { name: /Settings/ });
      expect(
        group.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("are not on the collapsed rail, and not shown without the old Roadmap", () => {
      api.access.current = roadmapAccess;
      const { unmount } = renderAt("/product-hub");
      expect(screen.queryByTestId("hub-old-roadmap-tools")).toBeNull();
      unmount();
      api.access.current = { permissions: [], features: [] };
      openPanel();
      renderAt("/product-hub");
      expect(screen.queryByTestId("hub-old-roadmap-tools")).toBeNull();
    });
  });

  it("opens the panel as a drawer from the menu button, and closes it on Escape or outside", () => {
    api.count.current = 1;
    renderAt("/product-hub");
    const menu = screen.getByTestId("hub-menu-button");
    expect(menu.getAttribute("aria-label")).toContain("Something is waiting on you");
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
});
