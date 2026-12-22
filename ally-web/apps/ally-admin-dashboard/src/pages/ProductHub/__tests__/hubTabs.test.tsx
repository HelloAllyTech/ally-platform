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
}));

// Recent chats (revamp R1) reads ideas and the Roadmap: its own suite covers it.
// The badge's shared count reads what waits; here the server's count stands for it.
vi.mock("../needs-you/useDecisionsTotal", () => ({ useDecisionsTotal: (n: number) => n }));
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
vi.mock("../HubUpdatesBell", () => ({
  HubUpdatesBell: ({ place }: { place: string }) => (
    <button type="button" data-testid={`bell-${place}`}>
      bell
    </button>
  ),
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
  Object.assign(s, {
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
  it("is Home, Roadmap, Needs you and Bugs with their counts, then the bell and Settings", () => {
    tabsAt("/product-hub");
    expect(names()).toEqual(["Home", "Roadmap", "Decisions4", "Bugs3", "Settings"]);
    expect(within(tabs()).getByLabelText("4 waiting on you").textContent).toBe("4");
    expect(screen.getByTestId("hub-bugs-waiting").textContent).toBe("3");
    // The bell sits at the right end, before Settings.
    const bell = screen.getByTestId("bell-panel");
    const settings = screen.getByTestId("hub-nav-settings");
    expect(bell.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No second row off Needs you.
    expect(screen.queryByTestId("hub-needs-tabs")).toBeNull();
  });

  it("keeps Interviews, Updates, Manual and Strategy out of the tabs (they are in Tools)", () => {
    s.strategy = true;
    tabsAt("/product-hub/strategy");
    expect(names()).toEqual(["Home", "Roadmap", "Decisions4", "Bugs3", "Settings"]);
    expect(screen.queryByTestId("mid-strategy")).toBeNull();
  });

  it("has no Bugs tab without the old Bugs tab's gate", () => {
    s.bugs = false;
    tabsAt("/product-hub");
    expect(names()).toEqual(["Home", "Roadmap", "Decisions4", "Settings"]);
  });

  it.each([
    ["/product-hub", ["Home"]],
    ["/product-hub/ideas/i-1", ["Home"]],
    ["/product-hub/roadmap", ["Roadmap"]],
    ["/product-hub/roadmap/OPP-1", ["Roadmap"]],
    ["/product-hub/bugs", ["Bugs3"]],
    ["/product-hub/settings/old-roadmap", ["Settings"]],
  ])("lights the tab of %s", (path, want) => {
    tabsAt(path);
    expect(lit()).toEqual(want);
  });

  it("shows Needs you's lists as a second row on its page, each where ally-be counts it", () => {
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
    ).toEqual(["Questions1", "Edits to review2", "Replies & mentions", "Ready for next step1"]);
    expect(lit()).toEqual(["Decisions4", "Edits to review2"]);
    expect(
      within(row)
        .getByRole("link", { name: /Edits to review/ })
        .getAttribute("href"),
    ).toBe("/product-hub/needs-you?show=edits");
  });

  it("shows no second row on the Decisions list itself: it is one list with a kind filter (HP11)", () => {
    tabsAt("/product-hub/needs-you");
    expect(screen.queryByTestId("hub-needs-tabs")).toBeNull();
    expect(lit()).toEqual(["Decisions4"]);
  });

  it("sits under the page top in the Hub, with no left panel", () => {
    hubAt("/product-hub");
    expect(screen.getByTestId("hub-tabs")).toBeTruthy();
    expect(screen.queryByTestId("hub-panel")).toBeNull();
    expect(screen.getByText("home page")).toBeTruthy();
  });
});

describe("the Hub's tabs in the new design system (toggle design_system_v2)", () => {
  it("draws the same sections and counts with the library's tab bar", async () => {
    const { configureStore } = await import("@reduxjs/toolkit");
    const { Provider } = await import("react-redux");
    const store = configureStore({ reducer: { user: () => ({ features: ["design_system_v2"] }) } });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/product-hub/roadmap"]}>
          <HubTabs needsYouCount={4} />
        </MemoryRouter>
      </Provider>,
    );
    const nav = screen.getByRole("navigation", { name: /./ });
    const links = within(nav).getAllByRole("link");
    expect(links.map(a => a.textContent)).toEqual([
      "Home",
      "Roadmap",
      "Decisions4",
      "Bugs3",
      "Settings",
    ]);
    expect(
      links.filter(a => a.getAttribute("aria-current") === "page").map(a => a.textContent),
    ).toEqual(["Roadmap"]);
    expect(screen.getByTestId("bell-panel")).toBeInTheDocument();
    expect(screen.getByTestId("hub-needs-count").textContent).toBe("4");
    // The old row is not also drawn.
    expect(screen.queryByTestId("hub-nav-home")).toBeNull();
  });
});
