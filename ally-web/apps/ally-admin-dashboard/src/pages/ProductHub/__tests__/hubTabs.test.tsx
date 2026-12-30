import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Hub's tab bar (12-15, owner: canvas "Layout ideas"): Home · Roadmap · Needs you · Bugs, and
 * Settings at the right end; on Needs you, its lists as a second row. It replaced the left panel.
 */
const s = vi.hoisted(() => ({
  userId: null as number | null,
  interviews: true,
  bugs: true,
  updates: true,
  manual: true,
  roadmapRole: true,
  strategy: false,
  prds: 1,
}));

// Recent chats (revamp R1) reads ideas and the Roadmap: its own suite covers it.
// The badge's shared count reads what waits; here the server's count stands for it.
const sees = vi.hoisted(() => ({ settings: true }));
vi.mock("../settings/access", () => ({ useSeesSettings: () => sees.settings }));
vi.mock("../needs-you/useDecisionsTotal", () => ({
  useDecisionsTotal: (n: number) => n,
  usePrdWaitingCount: () => s.prds,
}));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../RecentChats", () => ({ RecentChats: () => null, RecentChatsRail: () => null }));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "", userId: s.userId }),
}));
vi.mock("../interviews/InterviewsList", () => ({
  useCanSeeInterviews: () => s.interviews,
  InterviewsList: () => <div data-testid="mid-interviews" />,
}));
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: s.bugs }),
  useBugsWaitingCount: () => 3,
}));
vi.mock("../bugs/BugsList", () => ({ BugsList: () => <div data-testid="mid-bugs" /> }));
vi.mock("../updates/useHubUpdates", () => ({
  useCanSeeUpdates: () => ({ allowed: s.updates, accessKnown: true }),
}));
vi.mock("../updates/UpdatesList", () => ({ UpdatesList: () => <div data-testid="mid-updates" /> }));
vi.mock("../manual/access", () => ({
  useManualAccess: () => ({ see: s.manual, manage: false, known: true }),
  WithRoadmapRole: ({
    children,
    fallback = null,
  }: {
    children: React.ReactNode;
    fallback?: React.ReactNode;
  }) => <>{s.roadmapRole ? children : fallback}</>,
}));
vi.mock("../home/SinceAway", () => ({
  useMissedUpdates: () => ({ missed: [] }),
}));
vi.mock("../HubUpdateToast", () => ({
  HubUpdateToast: () => null,
}));
vi.mock("../HubHeader", () => ({ HubHeader: () => <header /> }));
vi.mock("../hubLive", () => ({ useHubListeners: () => undefined, hubWatch: () => ({}) }));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouCountQuery: () => ({ data: { count: 4 } }),
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("../home/HubHome", () => ({ HubHome: () => <p>home page</p> }));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  useHubStrategy: () => ({ see: s.strategy, known: true, isOwner: false, views: ["strategy"] }),
}));
vi.mock("../strategy/StrategyPane", () => ({
  StrategyPane: () => <div data-testid="mid-strategy" />,
}));

const { ProductHub } = await import("../ProductHub");
const { HubTabs } = await import("../HubTabs");

beforeEach(() => {
  sees.settings = true;
  Object.assign(s, {
    prds: 1,
    strategy: false,
    userId: null,
    interviews: true,
    bugs: true,
    updates: true,
    manual: true,
    roadmapRole: true,
  });
  window.localStorage.clear();
});

const tabsAt = (path: string, needs?: Record<string, number>) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HubTabs needsYouCount={4} needs={needs as never} />
    </MemoryRouter>,
  );

const hubAt = (path = "/product-hub") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/*" element={<ProductHub />} />
      </Routes>
    </MemoryRouter>,
  );

const tabs = () => screen.getByTestId("hub-tabs");
const names = () =>
  within(tabs())
    .getAllByRole("link")
    .map(a => a.textContent);
const lit = () =>
  within(tabs())
    .getAllByRole("link")
    .filter(a => a.getAttribute("aria-current") === "page")
    .map(a => a.textContent);

describe("the Hub's tabs (12-15)", () => {
  it("is Ideas, Decisions and Roadmap, then Settings, which counts the bugs that wait (12-30)", () => {
    tabsAt("/product-hub");
    expect(names()).toEqual(["Ideas", "Decisions4", "Roadmap", "Settings3"]);
    expect(within(tabs()).getByLabelText("4 waiting on you").textContent).toBe("4");
    expect(screen.getByTestId("hub-bugs-waiting").textContent).toBe("3");
    // 12-22: no updates bell beside Settings; the row holds only its sections.
    expect(within(tabs()).queryAllByRole("button")).toEqual([]);
    // No second row off Needs you.
    expect(screen.queryByTestId("hub-needs-tabs")).toBeNull();
  });

  it("keeps Interviews, Updates, Manual and Strategy out of the tabs (they are in Tools)", () => {
    s.strategy = true;
    tabsAt("/product-hub/strategy");
    expect(names()).toEqual(["Ideas", "Decisions4", "Roadmap", "Settings3"]);
    expect(screen.queryByTestId("mid-strategy")).toBeNull();
  });

  it("has no Settings for someone who looks after no tab and can open no tool (12-25)", () => {
    sees.settings = false;
    tabsAt("/product-hub");
    expect(names()).toEqual(["Ideas", "Decisions4", "Roadmap"]);
    sees.settings = true;
  });

  it("counts no bugs on Settings without the old Bugs tab's gate", () => {
    s.bugs = false;
    tabsAt("/product-hub");
    expect(names()).toEqual(["Ideas", "Decisions4", "Roadmap", "Settings"]);
  });

  it.each([
    ["/product-hub", ["Ideas"]],
    ["/product-hub/ideas/i-1", ["Ideas"]],
    ["/product-hub/roadmap", ["Roadmap"]],
    ["/product-hub/roadmap/OPP-1", ["Roadmap"]],
    ["/product-hub/bugs", ["Settings3"]],
    ["/product-hub/settings/old-roadmap", ["Settings3"]],
  ])("lights the tab of %s", (path, want) => {
    tabsAt(path);
    expect(lit()).toEqual(want);
  });

  it("shows a list opened from elsewhere beside PRDs and Questions, only while it is open", () => {
    tabsAt("/product-hub/needs-you?show=edits", {
      count: 4,
      questions: 1,
      edits: 2,
      replies: 0,
      ready: 1,
    });
    const row = screen.getByTestId("hub-needs-tabs");
    expect(
      within(row)
        .getAllByRole("link")
        .map(a => a.textContent),
    ).toEqual(["PRDs1", "Questions3", "Edits to review2"]);
    expect(lit()).toEqual(["Decisions4", "Edits to review2"]);
    expect(
      within(row)
        .getByRole("link", { name: /Edits to review/ })
        .getAttribute("href"),
    ).toBe("/product-hub/needs-you?show=edits");
  });

  it.each([
    ["/product-hub/needs-you", "Questions3"],
    ["/product-hub/needs-you?q=1", "Questions3"],
    ["/product-hub/needs-you/leader/OPP-1", "Questions3"],
    ["/product-hub/needs-you/prds", "PRDs1"],
    ["/product-hub/needs-you/drafts/d1", "PRDs1"],
    ["/product-hub/needs-you/decide/o1", "PRDs1"],
  ])("Decisions is PRDs and Questions, two places (12-30): %s", (path, want) => {
    tabsAt(path);
    const row = within(screen.getByTestId("hub-needs-tabs"));
    expect(row.getAllByRole("link").map(a => a.textContent)).toEqual(["PRDs1", "Questions3"]);
    expect(lit()).toEqual(["Decisions4", want]);
  });

  it("opens Decisions on PRDs, or on Questions when only questions wait", () => {
    const { unmount } = tabsAt("/product-hub");
    const to = () => screen.getByRole("link", { name: /^Decisions/ }).getAttribute("href");
    expect(to()).toBe("/product-hub/needs-you/prds");
    unmount();
    s.prds = 0;
    tabsAt("/product-hub");
    expect(to()).toBe("/product-hub/needs-you");
  });

  it("sits under the page top in the Hub, with no left panel", () => {
    hubAt("/product-hub");
    expect(screen.getByTestId("hub-tabs")).toBeTruthy();
    expect(screen.queryByTestId("hub-panel")).toBeNull();
    expect(screen.getByText("home page")).toBeTruthy();
  });
});

describe("the Hub's tabs in the new design system", () => {
  it("draws the same sections and counts with the library's tab bar", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub/roadmap"]}>
        <HubTabs needsYouCount={4} />
      </MemoryRouter>,
    );
    const nav = screen.getByRole("navigation", { name: /./ });
    const links = within(nav).getAllByRole("link");
    expect(links.map(a => a.textContent)).toEqual(["Ideas", "Decisions4", "Roadmap", "Settings3"]);
    expect(
      links.filter(a => a.getAttribute("aria-current") === "page").map(a => a.textContent),
    ).toEqual(["Roadmap"]);
    expect(within(nav).queryAllByRole("button")).toEqual([]);
    expect(screen.getByTestId("hub-needs-count").textContent).toBe("4");
    // The old row is not also drawn.
    expect(screen.queryByTestId("hub-nav-home")).toBeNull();
  });
});
