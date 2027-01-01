import React from "react";

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Permissions, ROUTES } from "@constants";

/**
 * Strategy in the Product Hub (board HubStrategy, 11 Dec): the old Strategy page's views inside the
 * Hub, listed in the panel instead of tabs, with the old page's gates. Goals (product and strategy
 * goals) is for the Roadmap's owner, who edits them on the old Settings page today; the ranking
 * weights stay there.
 */
const s = vi.hoisted(() => ({
  permissions: [] as string[],
  features: ["product_roadmap", "product_hub"] as string[],
  role: "owner" as string | null,
  isOwner: true,
  badge: 2,
  weightsSkip: [] as unknown[],
  socket: [] as boolean[],
  plan: null as unknown,
}));

vi.mock("@pages/Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: s.permissions, features: s.features }),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<object>()),
  useGetRoadmapMeRoleQuery: (_: unknown, o?: { skip?: boolean }) =>
    o?.skip || s.role === null
      ? { data: undefined, isLoading: false, isError: false }
      : { data: { role: s.role }, isLoading: false, isError: false },
  useGetStrategyAgentMeQuery: (_: unknown, o?: { skip?: boolean }) => ({
    data: o?.skip ? undefined : { isOwner: s.isOwner },
    isLoading: false,
  }),
  useGetStrategyAgentStateQuery: (_: unknown, o?: { skip?: boolean }) => ({
    data: o?.skip ? undefined : { badge: { count: s.badge } },
    isLoading: false,
    isError: false,
  }),
  useGetRoadmapProductGoalsQuery: () => ({ data: [], isLoading: false }),
  useGetRoadmapStrategyGoalsQuery: () => ({ data: [], isLoading: false }),
  useGetRoadmapRankWeightsQuery: (_: unknown, o?: { skip?: boolean }) => {
    s.weightsSkip.push(o?.skip);
    return { data: undefined, isLoading: false };
  },
  useCreateRoadmapStrategyGoalMutation: () => [vi.fn(), { isLoading: false }],
  useRenameRoadmapStrategyGoalMutation: () => [vi.fn()],
  useDeleteRoadmapStrategyGoalMutation: () => [vi.fn()],
  useUpdateRoadmapRankWeightsMutation: () => [vi.fn()],
  useAssessMissingRoadmapGoalImpactMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("../../../hooks/useStrategyAgentSocket", () => ({
  useStrategyAgentSocket: (on: boolean) => s.socket.push(on),
}));
vi.mock("@pages/ProductStrategy/components/StrategyView", () => ({
  StrategyView: ({ isOwner }: { isOwner: boolean }) => (
    <div data-testid="view-strategy">{isOwner ? "owner" : "reader"}</div>
  ),
}));
vi.mock("@pages/ProductStrategy/components/targets/TargetsView", () => ({
  TargetsView: () => <div data-testid="view-targets" />,
}));
vi.mock("@pages/ProductStrategy/components/SettingsView", () => ({
  SettingsView: () => <div data-testid="view-settings" />,
}));
vi.mock("@pages/ProductStrategy/settings/ProductGoalsManager", () => ({
  ProductGoalsManager: () => <div data-testid="product-goals" />,
}));

vi.mock("@api/productHubShelf", async importOriginal => ({
  ...(await importOriginal<object>()),
  useGetHubPlanQuery: () => ({ data: { plan: s.plan }, isLoading: false, isError: false }),
}));

const { strategyViewsFor } = await import("../strategy/access");
const { StrategyPane } = await import("../strategy/StrategyPane");
const { HubStrategyPage } = await import("../strategy/HubStrategyPage");

const at = (path: string, node: React.ReactNode) =>
  render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);

beforeEach(() => {
  Object.assign(s, {
    permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
    features: ["product_roadmap", "product_hub"],
    role: "owner",
    isOwner: true,
    badge: 2,
    weightsSkip: [],
    socket: [],
  });
});

describe("which views someone gets", () => {
  it("gives the strategy's owner the old page's four, Goals to the Roadmap's owner, the strategy to everyone", () => {
    expect(strategyViewsFor(true, true)).toEqual([
      "questions",
      "strategy",
      "plan",
      "targets",
      "goals",
      "settings",
    ]);
    expect(strategyViewsFor(true, false)).toEqual([
      "questions",
      "strategy",
      "plan",
      "targets",
      "settings",
    ]);
    expect(strategyViewsFor(false, true)).toEqual(["strategy", "plan", "goals"]);
    expect(strategyViewsFor(false, false)).toEqual(["strategy", "plan"]);
  });
});

describe("Strategy's views in the panel", () => {
  it("lists the owner's views with the questions waiting, and lights the one open", () => {
    at(`${ROUTES.PRODUCT_HUB}/strategy?view=goals`, <StrategyPane />);
    const pane = screen.getByTestId("hub-strategy-pane");
    expect(
      within(pane)
        .getAllByRole("link")
        .map(a => a.textContent),
    ).toEqual(["Questions2", "The strategy", "Plan", "Targets", "Goals", "Settings"]);
    expect(screen.getByLabelText("2 questions waiting on you").textContent).toBe("2");
    expect(screen.getByTestId("hub-strategy-view-goals").getAttribute("aria-current")).toBe("page");
    // The first view is the page's own address, without ?view=.
    expect(screen.getByTestId("hub-strategy-view-questions").getAttribute("href")).toBe(
      `${ROUTES.PRODUCT_HUB}/strategy`,
    );
  });

  it("gives a reader the strategy and the plan, read-only, and no count", () => {
    s.isOwner = false;
    s.role = "viewer";
    at(`${ROUTES.PRODUCT_HUB}/strategy`, <StrategyPane />);
    const pane = screen.getByTestId("hub-strategy-pane");
    expect(
      within(pane)
        .getAllByRole("link")
        .map(a => a.textContent),
    ).toEqual(["The strategy", "Plan"]);
    // The page itself says it is read-only (StrategyView); the panel doesn't repeat it.
    expect(pane.textContent).not.toContain("Only its owner");
  });
});

describe("the Strategy page in the Hub", () => {
  it("opens the owner on Questions, which now only points to Decisions, and listens for live updates", () => {
    // Owner, 2026-12-19: Strategy's questions are answered in Decisions and nowhere else.
    at(`${ROUTES.PRODUCT_HUB}/strategy`, <HubStrategyPage />);
    expect(screen.queryByTestId("view-questions")).toBeNull();
    expect(screen.getByTestId("strategy-questions-moved")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Decisions" }).getAttribute("href")).toBe(
      `${ROUTES.PRODUCT_HUB}/needs-you`,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Questions" })).toBeTruthy();
    expect(s.socket).toContain(true);
  });

  it("opens a reader on the strategy, read-only, even when asked for another view", () => {
    s.isOwner = false;
    s.role = "viewer";
    at(`${ROUTES.PRODUCT_HUB}/strategy?view=settings`, <HubStrategyPage />);
    expect(screen.getByTestId("view-strategy").textContent).toBe("reader");
    expect(screen.queryByTestId("view-settings")).toBeNull();
  });

  it("shows Goals without the ranking weights, which stay in the old Roadmap", () => {
    at(`${ROUTES.PRODUCT_HUB}/strategy?view=goals`, <HubStrategyPage />);
    const goals = screen.getByTestId("hub-strategy-goals");
    expect(within(goals).getByTestId("product-goals")).toBeTruthy();
    expect(within(goals).getByText("Product strategy goals")).toBeTruthy();
    expect(within(goals).queryByText("Ranking weights")).toBeNull();
    expect(s.weightsSkip).toEqual(expect.arrayContaining([true]));
    expect(s.weightsSkip).not.toContain(false);
    expect(
      within(goals)
        .getByRole("link", { name: /old Roadmap's Settings/ })
        .getAttribute("href"),
    ).toBe("/roadmap/settings");
  });

  it("is not open without a Roadmap role, the old route's gate", () => {
    s.role = "none";
    at(`${ROUTES.PRODUCT_HUB}/strategy`, <HubStrategyPage />);
    expect(screen.getByRole("note").textContent).toBe(
      "Strategy isn't open to you. Ask the product owner if you need it.",
    );
    expect(screen.queryByTestId("view-questions")).toBeNull();
  });

  it("is not open without the Roadmap's toggle, and asks nothing of the strategy agent", () => {
    s.features = ["product_hub"];
    at(`${ROUTES.PRODUCT_HUB}/strategy`, <HubStrategyPage />);
    expect(screen.getByRole("note")).toBeTruthy();
    expect(s.socket).not.toContain(true);
  });
});

describe("the plan the Hub agent goes by", () => {
  it("says so before the first one", () => {
    s.plan = null;
    at(`${ROUTES.PRODUCT_HUB}/strategy?view=plan`, <HubStrategyPage />);
    expect(screen.getByText(/No plan yet/)).toBeTruthy();
  });

  it("shows each goal with its number and the work chosen for it", () => {
    const goal = { unit: "%", measuredOn: "2027-01-01", why: "It is why they buy." };
    s.plan = {
      at: "2027-01-01T05:00:00.000Z",
      challenge: "Few finish",
      approach: "Make practice the default.",
      limits: ["No new languages"],
      goals: [
        { id: "m1", name: "Learners who improve", value: 10, ...goal },
        { id: "m2", name: "Active organisations", value: null, ...goal },
      ],
      together: "First practice, then more organisations.",
      work: [
        { id: "d1", title: "Practise again", goalId: "m1", why: "Most stop.", stage: "next" },
        { id: "d2", title: "For a goal since removed", goalId: "gone", why: "", stage: "yes" },
      ],
      tasks: [{ what: "Call the quiet ones", why: "They never started." }],
      learned: [{ what: "Short sessions rate lower", suggest: "" }],
      conflicts: [{ question: "Who first?", reading: "Training centres" }],
    };
    at(`${ROUTES.PRODUCT_HUB}/strategy?view=plan`, <HubStrategyPage />);
    const plan = screen.getByTestId("hub-plan");
    const link = within(plan).getByRole("link", { name: "Practise again" });
    expect(link.getAttribute("href")).toContain("/drafts/d1");
    expect(link.parentElement?.textContent).toContain("Next in line");
    for (const t of [/Today: 10/, /No number yet/, /Nothing chosen for this goal/])
      expect(within(plan).getByText(t)).toBeTruthy();
    for (const t of ["For a goal since removed", "Call the quiet ones", "Who first?"])
      expect(within(plan).getByText(t)).toBeTruthy();
    expect(plan.textContent).not.toContain("Suggested:");
  });
});
