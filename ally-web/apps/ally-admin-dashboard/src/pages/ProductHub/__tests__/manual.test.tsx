import "@constants";
import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Permissions, en } from "@constants";
import type { ManualPageDetail, ManualPageRow, ManualState } from "@types";

/**
 * The Product Manual in the Hub (chunk 10j, board HubManual): the old Manual's data and API
 * (`/v1/product-manual`), shown in the Hub's panel and page, behind the old route's gates.
 */
const row = (slug: string, title: string, extra: Partial<ManualPageRow> = {}): ManualPageRow => ({
  slug,
  title,
  summary: "",
  parentSlug: null,
  position: 0,
  kind: "page",
  roles: [],
  surfaces: [],
  journeys: [],
  releaseState: "live",
  verifiedAt: null,
  updatedAt: "2026-12-09T10:00:00Z",
  ...extra,
});

const rows: ManualPageRow[] = [
  row("learners", "Learners", { kind: "section" }),
  row("certificates", "Certificates for learners who finish every required module of a course", {
    parentSlug: "learners",
    roles: ["learner"],
    surfaces: ["web"],
    releaseState: "next",
    verifiedAt: "2026-12-08T10:00:00Z",
  }),
  row("debrief", "Debrief", { parentSlug: "learners", position: 1 }),
];

const certificates: ManualPageDetail = {
  ...rows[1],
  body: "A learner gets a certificate.\n\n## Renaming a course\n\nNew names. See [[debrief]].\n\n## Re-issuing\n\nAsk.",
  verifiedRef: null,
  backlinks: [{ slug: "debrief", title: "Debrief" }],
  outlinks: [{ slug: "debrief", title: "Debrief" }],
  breadcrumb: [{ slug: "learners", title: "Learners" }],
  children: [],
  lastChange: null,
};

const s = vi.hoisted(() => ({
  permissions: [] as string[],
  features: [] as string[],
  role: "idea" as string,
  canAdminister: false,
  send: vi.fn(),
}));

const manualState = (): ManualState => ({
  agentState: "idle",
  banner: null,
  budget: { monthlyBudgetUsd: 100, spentUsd: 0, reservedUsd: 0 },
  lastRun: null,
  nextRunAt: null,
  openProposals: 0,
  openGaps: 0,
  analyticsAvailable: false,
  canAdminister: s.canAdminister,
});

// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapMeRoleQuery: () => ({ data: { role: s.role }, isLoading: false, isError: false }),
  useGetManualTreeQuery: () => ({
    data: rows,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useGetManualStateQuery: () => ({ data: manualState(), isLoading: false }),
  useGetManualPageQuery: (slug: string) =>
    slug === "certificates"
      ? { data: certificates, isLoading: false, isFetching: false, isError: false }
      : {
          data: undefined,
          isLoading: false,
          isFetching: false,
          isError: true,
          error: { status: 404 },
          refetch: vi.fn(),
        },
  useGetManualConversationsQuery: () => ({ data: [] }),
  useLazyGetManualConversationQuery: () => [vi.fn()],
  useDeleteManualConversationMutation: () => [vi.fn(), { isLoading: false }],
  useLazyGetManualChangesQuery: () => [vi.fn()],
  useRevertManualPageMutation: () => [vi.fn(), { isLoading: false }],
  useGetManualChangesQuery: () => ({ data: [], isLoading: false, isError: false }),
  useSearchManualQuery: (_args: unknown, opts?: { skip?: boolean }) => ({
    data: opts?.skip
      ? undefined
      : [{ slug: "debrief", title: "Debrief", parentTitle: "Learners", snippet: "", rank: 1 }],
    isFetching: false,
    isError: false,
  }),
  useSaveManualDraftMutation: () => [vi.fn(), { isLoading: false }],
  useDismissManualDraftMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHub", () => ({
  useGetHubSettingsAccessQuery: () => ({
    data: { settings: true },
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubSettingsQuery: () => ({
    data: undefined,
    isLoading: true,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@pages/Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: s.permissions, features: s.features }),
}));
// The chat's stream: what the composer sends is all this suite checks.
vi.mock("@pages/ProductManual/hooks/useManualChatStream", () => ({
  MANUAL_MESSAGE_MAX: 4000,
  useManualChatStream: () => ({
    state: { conversationId: null, messages: [], drafts: [], streaming: false },
    send: s.send,
    stop: vi.fn(),
    load: vi.fn(),
    reset: vi.fn(),
    updateDraft: vi.fn(),
  }),
}));
// The settings sections have their own suites (AdminDrawer's); here they only say who they are.
vi.mock("@pages/ProductManual/components/AdminDrawer", () => ({
  ManualAdminSections: () => <p>manual settings sections</p>,
}));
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
vi.mock("../interviews/InterviewsList", () => ({
  InterviewsList: () => <div data-testid="mid-interviews" />,
  useCanSeeInterviews: () => s.features.includes("product_roadmap"),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  // Strategy's own gates are tested in strategy.test.tsx; here the panel has no Strategy cell.
  useHubStrategy: () => ({ see: false, known: true, isOwner: false, views: ["strategy"] }),
}));

const { ToolColumn } = await import("../ToolColumn");
const { useToolLinks } = await import("../HubHeader");
const { HubManualPage } = await import("../manual/HubManualPage");
const { HubSettings } = await import("../settings/HubSettings");
const { resetHubManualUi } = await import("../manual/useHubManual");

const VIEW = Permissions.VIEW_PRODUCT_ROADMAP;

const Where: React.FC = () => {
  const location = useLocation();
  return <span data-testid="where">{`${location.pathname}${location.search}`}</span>;
};

/** The Manual's pages with its contents beside them, as ProductHub lays them out (revamp R1). */
const hubTree = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route element={<ToolColumn tool="manual" />}>
        <Route path="/product-hub/manual/*" element={<HubManualPage />} />
      </Route>
      <Route path="/product-hub/settings/*" element={<HubSettings />} />
      <Route path="*" element={<p>elsewhere</p>} />
    </Routes>
    <Where />
  </MemoryRouter>
);

const renderHub = (path: string) => render(hubTree(path));

/** The Tools menu's entries for the signed-in person, by key. */
const ToolKeys: React.FC = () => (
  <p data-testid="tool-keys">
    {useToolLinks()
      .map(l => l.key)
      .join(",")}
  </p>
);
const toolKeys = () => {
  render(
    <MemoryRouter>
      <ToolKeys />
    </MemoryRouter>,
  );
  return screen.getByTestId("tool-keys").textContent;
};

beforeEach(() => {
  s.permissions = [VIEW];
  s.features = ["product_hub", "product_roadmap", "product_manual"];
  s.role = "idea";
  s.canAdminister = false;
  s.send.mockReset().mockResolvedValue(undefined);
  resetHubManualUi();
});
afterEach(() => resetHubManualUi());

describe("Tools: Manual", () => {
  it("comes after Interviews and Updates in the Tools menu", () => {
    s.permissions = [VIEW, Permissions.EDIT_BLOG];
    s.features = [...s.features, "product_updates"];
    expect(toolKeys()).toBe("interviews,manual,updates");
  });

  it("shows the contents tree beside its pages", async () => {
    renderHub("/product-hub/manual/certificates");
    const pane = await screen.findByTestId("hub-manual-pane");
    expect(within(screen.getByTestId("hub-tool-list")).getByTestId("hub-manual-pane")).toBe(pane);
    expect(within(pane).getByText("Product manual")).toBeInTheDocument();
    // Sections, then their pages; the page you're on is open in the tree, its title whole.
    const tree = within(pane).getByRole("tree");
    expect(within(tree).getByText("Learners")).toBeInTheDocument();
    const current = within(tree).getByRole("treeitem", { current: "page" });
    expect(current.textContent).toContain(rows[1].title);
    expect(current.querySelector(".truncate")).toBeNull();
    expect(within(pane).getByRole("button", { name: /search the manual/i })).toBeInTheDocument();
    expect(within(pane).getByRole("button", { name: "Recent changes" })).toBeInTheDocument();
    expect(within(pane).getByRole("link", { name: "Map" })).toHaveAttribute(
      "href",
      "/product-hub/manual?view=map",
    );
  });

  it("opens a page from the tree, inside the Hub", async () => {
    renderHub("/product-hub/manual/certificates");
    const pane = await screen.findByTestId("hub-manual-pane");
    fireEvent.click(within(pane).getByRole("treeitem", { name: /Debrief/ }));
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/manual/debrief");
  });

  it("keeps Role and Surface behind the filter button", async () => {
    renderHub("/product-hub/manual/certificates");
    const pane = await screen.findByTestId("hub-manual-pane");
    expect(within(pane).queryByRole("group", { name: en.productManual.tree.role })).toBeNull();
    fireEvent.click(within(pane).getByRole("button", { name: "Filters" }));
    expect(within(pane).getByRole("group", { name: en.productManual.tree.role })).toBeVisible();
    expect(within(pane).getByRole("group", { name: en.productManual.tree.surface })).toBeVisible();
  });

  it.each([
    ["without the product_manual toggle", () => (s.features = ["product_hub", "product_roadmap"])],
    ["without the Roadmap's view permission", () => (s.permissions = [])],
    ["without a Roadmap role", () => (s.role = "none")],
  ])("is not there %s", (_label, setUp) => {
    setUp();
    // A Roadmap role is read from the server when the menu draws, so it hides the item there.
    if (s.role !== "none") expect(toolKeys()).not.toContain("manual");
    renderHub("/product-hub/manual/certificates");
    expect(screen.queryByTestId("hub-manual-pane")).toBeNull();
  });
});

describe("Hub Manual page", () => {
  it("shows a page: breadcrumb, whole title, status line, body, On this page, Pages that link here", async () => {
    renderHub("/product-hub/manual/certificates");
    const page = await screen.findByTestId("hub-manual");
    const title = within(page).getByRole("heading", { level: 1 });
    expect(title.textContent).toBe(rows[1].title);
    expect(title.className).not.toContain("truncate");
    const crumbs = within(page).getByRole("navigation", { name: en.productManual.breadcrumb });
    expect(within(crumbs).getByRole("link", { name: "Learners" })).toHaveAttribute(
      "href",
      "/product-hub/manual/learners",
    );
    const status = within(page).getByTestId("hub-manual-status").textContent;
    expect(status).toContain("Updated 9 Dec");
    expect(status).toContain("Checked against the code 8 Dec");
    expect(status).toContain("Ships in next release");
    expect(within(page).getByTestId("hub-manual-ships-next")).toBeInTheDocument();
    // The body's links stay in the Hub.
    expect(within(page).getAllByRole("link", { name: "Debrief" })[0]).toHaveAttribute(
      "href",
      "/product-hub/manual/debrief",
    );
    const aside = within(page).getByTestId("hub-manual-aside");
    const onPage = within(aside).getByRole("navigation", { name: "On this page" });
    expect(within(onPage).getByText("Renaming a course")).toBeInTheDocument();
    expect(within(onPage).getByText("Re-issuing")).toBeInTheDocument();
    const linkHere = within(aside).getByRole("navigation", { name: "Pages that link here" });
    expect(within(linkHere).getByRole("link", { name: "Debrief" })).toHaveAttribute(
      "href",
      "/product-hub/manual/debrief",
    );
  });

  it("says Not yet checked for a page nobody has checked", async () => {
    const saved = certificates.verifiedAt;
    certificates.verifiedAt = null;
    try {
      renderHub("/product-hub/manual/certificates");
      const status = await screen.findByTestId("hub-manual-status");
      expect(status.textContent).toContain(en.productManual.notChecked);
    } finally {
      certificates.verifiedAt = saved;
    }
  });

  it("opens the page's history from History", async () => {
    renderHub("/product-hub/manual/certificates");
    fireEvent.click(await screen.findByRole("button", { name: "History" }));
    expect(
      await screen.findByText(en.productManual.changes.title(rows[1].title)),
    ).toBeInTheDocument();
    expect(await screen.findByText(en.productManual.changes.empty)).toBeInTheDocument();
  });

  it("opens every page's recent changes from the panel", async () => {
    renderHub("/product-hub/manual/certificates");
    const pane = await screen.findByTestId("hub-manual-pane");
    fireEvent.click(within(pane).getByRole("button", { name: "Recent changes" }));
    expect(
      await screen.findByText(en.productManual.changes.recentTitle, { selector: "h2, h3, div" }),
    ).toBeInTheDocument();
  });

  it("searches from the panel's field and opens a hit in the Hub", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderHub("/product-hub/manual/certificates");
      const pane = await screen.findByTestId("hub-manual-pane");
      fireEvent.click(within(pane).getByRole("button", { name: /search the manual/i }));
      const dialog = await screen.findByRole("dialog", { name: en.productManual.palette.label });
      fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "debrief" } });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      fireEvent.click(await within(dialog).findByRole("option", { name: /Debrief/ }));
      expect(screen.getByTestId("where").textContent).toBe("/product-hub/manual/debrief");
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks from the composer at the bottom, about this page", async () => {
    renderHub("/product-hub/manual/certificates");
    const composer = await screen.findByPlaceholderText(
      "Ask the manual, or ask it to change this page…",
    );
    fireEvent.change(composer, { target: { value: "Who can re-issue one?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(s.send).toHaveBeenCalledWith("Who can re-issue one?", { pageSlug: "certificates" });
    // The old Manual's chat opens in its place (sources, "Edited X · Undo", drafts).
    expect(await screen.findByTestId("hub-manual-chat")).toBeInTheDocument();
  });

  it("says a missing page isn't in the manual", async () => {
    renderHub("/product-hub/manual/nope");
    expect(await screen.findByText(en.productManual.unknownPage)).toBeInTheDocument();
  });

  it("isn't open without the manual's toggle", async () => {
    s.features = ["product_hub", "product_roadmap"];
    renderHub("/product-hub/manual/certificates");
    expect(await screen.findByText(/isn't open to you/)).toBeInTheDocument();
    expect(screen.queryByTestId("hub-manual")).toBeNull();
  });
});

describe("Hub Settings › Manual", () => {
  it("is there for a Roadmap manager, with the old drawer's sections", async () => {
    s.features = [...s.features, "product_roadmap_manage"];
    s.canAdminister = true;
    renderHub("/product-hub/settings/manual");
    // 12-15: the Manual is a Settings tab, and its settings are a switch away on that tab.
    const tabs = screen.getByRole("navigation", { name: "Settings" });
    const tab = within(tabs).getByTestId("hub-settings-tab-manual");
    expect(tab).toHaveAttribute("href", "/product-hub/manual");
    expect(tab).toHaveAttribute("aria-current", "page");
    const pair = within(tabs).getByRole("group", { name: "The Manual or its settings" });
    expect(within(pair).getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(pair).getByRole("link", { name: "Manual" })).toHaveAttribute(
      "href",
      "/product-hub/manual",
    );
    expect(await screen.findByText("manual settings sections")).toBeInTheDocument();
  });

  it("waits for the access read on a direct link instead of going back to People", async () => {
    // The store is empty for the first render of a fresh page load.
    const loaded = [...s.features, "product_roadmap_manage"];
    s.features = [];
    s.canAdminister = true;
    const view = renderHub("/product-hub/settings/manual");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/settings/manual");
    s.features = loaded;
    view.rerender(hubTree("/product-hub/settings/manual"));
    expect(await screen.findByText("manual settings sections")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/settings/manual");
  });

  it("is not there for anyone else, and its address goes back to People", async () => {
    renderHub("/product-hub/settings/manual");
    // The Manual itself is still a tab for them (they can read it); its settings are not.
    const tabs = screen.getByRole("navigation", { name: "Settings" });
    expect(within(tabs).getByTestId("hub-settings-tab-manual")).toHaveAttribute(
      "href",
      "/product-hub/manual",
    );
    expect(within(tabs).queryByTestId("hub-settings-switch")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/product-hub/settings/people"),
    );
    expect(screen.queryByText("manual settings sections")).toBeNull();
  });
});
