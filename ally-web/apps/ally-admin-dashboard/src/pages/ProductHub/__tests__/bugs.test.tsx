import "@constants";
import React from "react";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Permissions } from "@constants";
import { type BugFinding, BugFindingSource, BugFindingStatus } from "@types";

/**
 * Bugs in the Hub (chunk 10l, board HubBugs): Bug Hunter's own list and decisions, shown in the
 * Hub's panel and on a bug's page. Who sees it is the old Roadmap Bugs tab's rule; who decides is
 * Bug Hunter's (BUG_HUNTER_V2_VERDICTS), and the buttons are hidden, not disabled, for everyone else.
 */
const s = vi.hoisted(() => ({
  permissions: [] as string[],
  features: [] as string[],
  findings: [] as Record<string, unknown>[],
  detail: null as Record<string, unknown> | null,
  report: null as Record<string, unknown> | null,
  listArgs: [] as unknown[],
  approve: vi.fn(),
  reject: vi.fn(),
  start: vi.fn(),
  merge: vi.fn(),
  release: vi.fn(),
  detailError: null as unknown,
  refetchFinding: vi.fn(),
  findingPoll: undefined as number | undefined,
  count: null as number | null,
}));

const ok = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });

vi.mock("../settings/access", () => ({ useSeesSettings: () => true }));
// The badge's own counts are tested in hubTabs and shelf.
vi.mock("../needs-you/useDecisionsTotal", () => ({ usePrdWaitingCount: () => 0 }));
vi.mock("../manual/access", () => ({ useManualAccess: () => ({ see: false, known: true }) }));
vi.mock("../updates/useHubUpdates", () => ({ useCanSeeUpdates: () => ({ allowed: false }) }));
vi.mock("../pm-agent/access", () => ({ useHubPmAgent: () => ({ see: false }) }));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/bugHunter", () => ({
  useGetBugFindingsQuery: (args: unknown, opts?: { skip?: boolean }) => {
    if (opts?.skip) return { data: undefined, isError: false, refetch: vi.fn() };
    s.listArgs.push(args);
    return {
      data: { items: s.findings, count: s.count ?? s.findings.length },
      isError: false,
      refetch: vi.fn(),
    };
  },
  useGetBugFindingQuery: (_id: string, opts?: { skip?: boolean; pollingInterval?: number }) => {
    s.findingPoll = opts?.pollingInterval;
    return opts?.skip || !s.detail
      ? {
          data: undefined,
          isLoading: false,
          isError: !opts?.skip,
          error: s.detailError ?? { status: 404 },
          refetch: s.refetchFinding,
        }
      : { data: s.detail, isLoading: false, isError: false, refetch: s.refetchFinding };
  },
  useApproveBugFindingMutation: () => [s.approve, { isLoading: false }],
  useRejectBugFindingMutation: () => [s.reject, { isLoading: false }],
  useStartBugFixSessionMutation: () => [s.start, { isLoading: false }],
  useMergeBugFindingMutation: () => [s.merge, { isLoading: false }],
  useReleaseBugFindingMutation: () => [s.release, { isLoading: false }],
}));
vi.mock("@api/productRoadmap", () => ({
  useGetRoadmapOpportunityQuery: (_id: string, opts?: { skip?: boolean }) => ({
    data: opts?.skip ? undefined : (s.report ?? undefined),
  }),
}));
vi.mock("@pages/ProductHub/report-bug/ReportBugModal", () => ({
  ReportBugModal: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Report a bug">
      <button type="button" onClick={onClose}>
        close report
      </button>
    </div>
  ),
}));
vi.mock("@pages/Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: s.permissions, features: s.features }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The update toast (board F §2) has its own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdateToast", () => ({ HubUpdateToast: () => null }));
vi.mock("../home/SinceAway", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/SinceAway")>()),
  useMissedUpdates: () => ({ missed: [] }),
}));
// Recent chats has its own tests (shell.test.tsx).
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("../interviews/InterviewsList", () => ({
  InterviewsList: () => <div data-testid="mid-interviews" />,
  useCanSeeInterviews: () => true,
}));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  // Strategy's own gates are tested in strategy.test.tsx; here the panel has no Strategy cell.
  useHubStrategy: () => ({ see: false, known: true, isOwner: false, views: ["strategy"] }),
}));

const { BugPage, BugReportPage, BugsHome } = await import("../bugs/BugsPages");
const { BugsList } = await import("../bugs/BugsList");
const { HubTabs } = await import("../HubTabs");
const { ToolColumn } = await import("../ToolColumn");
const { resetBugsPane } = await import("../bugs/useHubBugs");
const { splitReport, statusStep, bugsInHub } = await import("../bugs/bugModel");
const { hubToolLinks, useToolLinks } = await import("../HubHeader");

const Where: React.FC = () => <span data-testid="where">{useLocation().pathname}</span>;

const finding = (id: string, extra: Partial<BugFinding> = {}): Record<string, unknown> => ({
  id,
  runId: null,
  repo: "ally-web",
  source: BugFindingSource.CODE_REVIEW,
  title: `Bug ${id}`,
  description: "Something broke.",
  file: null,
  evidence: null,
  severity: "medium",
  proven: false,
  touchesGuardedPath: false,
  reportedBugId: null,
  status: BugFindingStatus.NEW,
  prUrl: null,
  pr: null,
  report: null,
  study: null,
  confidence: null,
  rediscoveredCount: 0,
  decidedBy: null,
  decidedAt: null,
  escalationAnsweredBy: null,
  cancelledBy: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...extra,
});

const detail = (id: string, extra: Partial<BugFinding> & Record<string, unknown> = {}) => ({
  ...finding(id, extra),
  events: [],
  steps: [],
  releasable: false,
  releaseTarget: null,
  releaseBlockedReason: null,
  ...extra,
});

const VIEW = Permissions.VIEW_PRODUCT_ROADMAP;

beforeEach(() => {
  resetBugsPane();
  s.count = null;
  s.detailError = null;
  s.permissions = [VIEW];
  s.features = ["product_roadmap", "product_hub"];
  s.findings = [
    finding("v2-1", {
      title: "Logins fail on the second try after a password reset, every time, on every browser",
      status: BugFindingStatus.PENDING_APPROVAL,
      severity: "high" as BugFinding["severity"],
    }),
    finding("v2-2", { status: BugFindingStatus.FAILED, repo: "ally-be" }),
    finding("v2-3", { status: BugFindingStatus.FIXING }),
    finding("v2-4", { status: BugFindingStatus.RELEASED }),
  ];
  s.detail = null;
  s.report = null;
  s.listArgs = [];
  for (const fn of [s.approve, s.reject, s.start, s.merge, s.release]) {
    fn.mockReset().mockReturnValue(ok({}));
  }
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/bugs" element={<BugsHome />} />
        <Route path="/product-hub/bugs/report/:reportId" element={<BugReportPage />} />
        <Route path="/product-hub/bugs/:id" element={<BugPage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

const listAt = (path = "/product-hub/bugs") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <BugsList />
      <Where />
    </MemoryRouter>,
  );

describe("Bugs with none picked (12-24)", () => {
  const phone = window.matchMedia;
  const desktop = () => {
    window.matchMedia = ((query: string) => ({
      ...phone(query),
      matches: query === "(min-width: 1024px)",
    })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = phone;
  });

  it("opens the first bug in the list on a desktop, and stays on the list on a phone", () => {
    s.detail = detail("v2-1");
    const { unmount } = renderAt("/product-hub/bugs");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/bugs");
    unmount();
    desktop();
    renderAt("/product-hub/bugs");
    expect(screen.getByTestId("where").textContent).toMatch(/^\/product-hub\/bugs\/v2-/);
  });

  it("says there are none when there are none", () => {
    s.findings = [];
    desktop();
    renderAt("/product-hub/bugs");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/bugs");
    expect(screen.queryByText("Pick a bug to read it here.")).toBeNull();
  });
});

describe("Hub tabs: Bugs", () => {
  const panelAt = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <HubTabs needsYouCount={0} />
      </MemoryRouter>,
    );

  const toolKeys = () => {
    let keys: string[] = [];
    const Probe = () => {
      keys = useToolLinks().map(l => l.key);
      return null;
    };
    render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    ).unmount();
    return keys;
  };

  it("is under Settings, which lights on its pages (12-30), with the bugs list beside the page", () => {
    panelAt("/product-hub/bugs/v2-1");
    const links = within(screen.getByTestId("hub-tabs"))
      .getAllByRole("link")
      .map(l => l.textContent?.replace(/\d+$/, ""));
    expect(links).toEqual(["Ideas", "Decisions", "Roadmap", "Settings"]);
    expect(screen.getByRole("link", { name: /^Settings/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    // The tabs hold no list: the bugs list sits beside the page (revamp R1).
    expect(within(screen.getByTestId("hub-tabs")).queryByTestId("hub-bugs-list")).toBeNull();
    cleanup();
    render(
      <MemoryRouter initialEntries={["/product-hub/bugs/v2-1"]}>
        <Routes>
          <Route element={<ToolColumn tool="bugs" />}>
            <Route path="/product-hub/bugs/:id" element={<p>bug page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(within(screen.getByTestId("hub-tool-list")).getByTestId("hub-bugs-list")).toBeTruthy();
  });

  it("is not there without the old Bugs tab's gate (permission and Roadmap toggle)", () => {
    s.permissions = [];
    expect(toolKeys()).not.toContain("bugs");
    s.permissions = [VIEW];
    s.features = ["product_hub"];
    expect(toolKeys()).not.toContain("bugs");
    // No request at all for people who can't see it.
    expect(s.listArgs).toEqual([]);
  });

  it("counts the bugs waiting on a decision only for people who may decide", () => {
    panelAt("/product-hub");
    expect(screen.queryByTestId("hub-bugs-waiting")).toBeNull();
    s.features = ["product_roadmap", "product_hub", "bug_hunter_v2_verdicts"];
    panelAt("/product-hub");
    expect(screen.getByTestId("hub-bugs-waiting").textContent).toBe("1");
    expect(screen.getByLabelText("1 bug waiting on you")).toBeTruthy();
  });

  it("is one of Settings' tools for whoever passes the gate (12-30)", () => {
    expect(toolKeys()).toContain("bugs");
  });

  it("the old Roadmap's own Bugs link stays gone", () => {
    const keys = hubToolLinks([VIEW], ["product_roadmap", "product_hub"]).map(l => l.key);
    expect(keys).not.toContain("bugs");
  });

  it("links to Builder's pages, not the closed Roadmap, for whoever has Builder (12-30)", () => {
    const keys = (more: string[]) =>
      hubToolLinks([VIEW], ["product_roadmap", "product_hub", ...more]).map(l => l.key);
    expect(keys([])).toEqual([]);
    expect(keys(["product_hub_settings"])).toEqual([]);
    expect(keys(["builder"])).toEqual(["builder"]);
  });

  it("moves into the Hub only for Product Hub holders who pass the old tab's gate", () => {
    expect(bugsInHub([VIEW], ["product_roadmap", "product_hub"])).toBe(true);
    expect(bugsInHub([VIEW], ["product_roadmap"])).toBe(false);
    expect(bugsInHub([], ["product_roadmap", "product_hub"])).toBe(false);
  });
});

describe("Bugs list", () => {
  it("opens on Needs you with counts per bucket, newest first, and uses Bug Hunter's own request", () => {
    listAt();
    expect(s.listArgs[0]).toEqual({ status: "all", limit: 100 });
    const rows = screen.getAllByTestId("hub-bug-row");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("Logins fail on the second try");
    expect(screen.getByTestId("hub-bugs-picker").getAttribute("placeholder")).toBe("Needs you");
    expect(screen.getByTestId("hub-bugs-count").textContent).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Pick which bugs" }));
    const options = screen.getAllByRole("option").map(o => o.textContent);
    expect(options).toEqual([
      "Needs you1",
      "Failed1",
      "In progress1",
      "Backlog0",
      "Merged1",
      "Done0",
    ]);
    fireEvent.click(screen.getByRole("option", { name: /Failed/ }));
    expect(screen.getAllByTestId("hub-bug-row").map(r => r.textContent)).toEqual([
      expect.stringContaining("Bug v2-2"),
    ]);
  });

  it("opens on the first section with bugs in it when nothing needs you (prod, 11 Dec)", () => {
    s.findings = [
      finding("done-1", { status: BugFindingStatus.MERGED }),
      finding("done-2", { status: BugFindingStatus.MERGED }),
    ];
    listAt();
    expect(screen.getByTestId("hub-bugs-picker").getAttribute("placeholder")).toBe("Merged");
    expect(screen.getAllByTestId("hub-bug-row")).toHaveLength(2);
  });

  it("says the list is the newest only under rows, and gives no mixed-store total", () => {
    s.findings = [finding("done-1", { status: BugFindingStatus.MERGED })];
    s.count = 183;
    listAt();
    expect(
      screen.getByText("Showing the newest bug. Older ones are on Bug Hunter's page."),
    ).toBeTruthy();
    expect(screen.queryByText(/of 183/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Pick which bugs" }));
    fireEvent.click(screen.getByRole("option", { name: /Backlog/ }));
    expect(screen.queryByText(/Showing the newest/)).toBeNull();
  });

  it("wraps titles (never an ellipsis) and shows severity, status and the meta line", () => {
    listAt();
    const row = screen.getAllByTestId("hub-bug-row")[0];
    const title = within(row).getByTitle(/Logins fail/);
    expect(title.className).toContain("line-clamp-3");
    expect(title.className).not.toContain("truncate");
    expect(row.textContent).toContain("High");
    expect(row.textContent).toContain("Code review");
  });

  it("searches as you type in the picker", () => {
    listAt();
    fireEvent.click(screen.getByRole("button", { name: "Pick which bugs" }));
    fireEvent.click(screen.getByRole("option", { name: /Done/ }));
    fireEvent.change(screen.getByTestId("hub-bugs-picker"), {
      target: { value: "nothing like it" },
    });
    expect(screen.queryAllByTestId("hub-bug-row")).toHaveLength(0);
    expect(screen.getByText("No bugs match. Clear the filters to see them all.")).toBeTruthy();
  });

  it("filters by repo with a count on the button, and Clear takes it off", () => {
    s.findings = [
      finding("a", { status: BugFindingStatus.FIXING, repo: "ally-be" }),
      finding("b", { status: BugFindingStatus.FIXING, repo: "ally-web" }),
    ];
    listAt();
    expect(screen.getAllByTestId("hub-bug-row")).toHaveLength(2);
    fireEvent.click(screen.getByTestId("hub-bugs-filter"));
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(dialog).getByLabelText(/ally-be/));
    expect(screen.getAllByTestId("hub-bug-row")).toHaveLength(1);
    expect(screen.getByTestId("hub-bugs-filter-count").textContent).toBe("1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear" }));
    expect(screen.getAllByTestId("hub-bug-row")).toHaveLength(2);
    expect(screen.queryByTestId("hub-bugs-filter-count")).toBeNull();
  });

  it("shows a ×N chip on bugs that look the same", () => {
    s.findings = [
      finding("a", { status: BugFindingStatus.FIXING, title: "Same bug", file: "x.ts" }),
      finding("b", { status: BugFindingStatus.FIXING, title: "Same bug", file: "x.ts" }),
    ];
    listAt();
    // Each copy carries the chip (Bug Hunter's own table does the same), never a lone row.
    const chips = screen.getAllByLabelText("2 look the same");
    expect(chips).toHaveLength(2);
    expect(chips[0].textContent).toBe("×2");
  });
});

describe("A bug's page", () => {
  const reported = () =>
    detail("v2-9", {
      source: BugFindingSource.REPORTED_BUG,
      reportedBugId: "opp-1",
      title: "The export button does nothing on the Reports page when a filter is on",
      description:
        "I clicked export and nothing happened.\n\nReported from: /reports?tab=all\nWhen: 9 Dec",
      evidence: "ReportsPage.tsx: onExport returns early when filters are set.",
      status: BugFindingStatus.PENDING_APPROVAL,
      severity: "high" as BugFinding["severity"],
      confidence: 0.9,
      study: { rootCause: "onExport returns early.", approach: "Drop the early return." } as never,
      prUrl: "https://github.com/x/y/pull/12",
      pr: { number: 12, url: "https://github.com/x/y/pull/12" } as never,
    });

  it("reads as a page: header, the reporter's words, evidence, plan, work log and the right column", () => {
    s.detail = reported();
    s.report = {
      code: "OPP-311",
      creator: { name: "Ankita Rao" },
      createdAt: "2026-12-09T09:00:00Z",
    };
    renderAt("/product-hub/bugs/v2-9");
    expect(screen.getByTestId("hub-bug-kind").textContent).toBe("OPP-311 · Bug · ally-web");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("export button");
    expect(screen.getByTestId("hub-bug-by").textContent).toContain("Reported by Ankita Rao");
    expect(screen.getByTestId("hub-bug-by").textContent).toContain("/reports?tab=all");
    const words = screen.getByTestId("hub-bug-words");
    expect(within(words).getByText("In Ankita's words")).toBeTruthy();
    expect(words.textContent).toContain("I clicked export and nothing happened.");
    expect(words.textContent).not.toContain("Reported from");
    expect(screen.getByTestId("hub-bug-evidence").textContent).toContain("onExport returns early");
    expect(screen.getByTestId("hub-bug-plan").textContent).toContain("Drop the early return.");
    expect(screen.getByTestId("hub-bug-plan").textContent).toContain("How sure: high");
    expect(screen.getByTestId("hub-bug-worklog")).toBeTruthy();
    const steps = screen.getByTestId("hub-bug-status");
    expect(within(steps).getByText("Waiting for approval").getAttribute("aria-current")).toBe(
      "step",
    );
    expect(screen.getByTestId("hub-bug-details").textContent).toContain("/reports?tab=all");
    expect(screen.getByTestId("hub-bug-pr").textContent).toContain("#12 on GitHub");
  });

  it("is read-only without BUG_HUNTER_V2_VERDICTS: no decision buttons at all", () => {
    s.detail = reported();
    renderAt("/product-hub/bugs/v2-9");
    expect(screen.queryByTestId("hub-bug-decisions")).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve fix" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject…" })).toBeNull();
  });

  it("with BUG_HUNTER_V2_VERDICTS offers Approve fix and Reject…, each asking first", async () => {
    s.features = ["product_roadmap", "product_hub", "bug_hunter_v2_verdicts"];
    s.detail = reported();
    renderAt("/product-hub/bugs/v2-9");
    expect(screen.getByRole("button", { name: "Reject…" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Merge" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Approve fix" }));
    expect(screen.getByText("Approve this fix?")).toBeTruthy();
    const approveButtons = screen.getAllByRole("button", { name: "Approve fix" });
    fireEvent.click(approveButtons[approveButtons.length - 1]);
    await waitFor(() => expect(s.approve).toHaveBeenCalledWith("v2-9"));
  });

  it("Reject asks why with Bug Hunter's reasons before it goes through", async () => {
    s.features = ["product_roadmap", "product_hub", "bug_hunter_v2_verdicts"];
    s.detail = reported();
    renderAt("/product-hub/bugs/v2-9");
    fireEvent.click(screen.getByRole("button", { name: "Reject…" }));
    expect(screen.getByText("Reject this bug?")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Reject" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(s.reject).not.toHaveBeenCalled();
  });

  it("offers Merge on an open PR and Release when releasable", () => {
    s.features = ["product_roadmap", "product_hub", "bug_hunter_v2_verdicts"];
    s.detail = detail("v2-5", {
      status: BugFindingStatus.PR_OPENED,
      prUrl: "https://github.com/x/y/pull/3",
    });
    renderAt("/product-hub/bugs/v2-5");
    expect(screen.getByRole("button", { name: "Merge" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve fix" })).toBeNull();
  });

  it("says Bug Hunter found it when nobody reported it", () => {
    s.detail = detail("v2-6", { status: BugFindingStatus.FIXING });
    renderAt("/product-hub/bugs/v2-6");
    expect(screen.getByTestId("hub-bug-by").textContent).toContain("Found by Bug Hunter");
    expect(screen.getByText("What Bug Hunter found")).toBeTruthy();
    expect(screen.getByText("Investigating").getAttribute("aria-current")).toBe("step");
  });

  it("says it isn't there, with a way back, when the bug can't be read", () => {
    renderAt("/product-hub/bugs/v2-404");
    expect(screen.getByText(/That bug isn't here/)).toBeTruthy();
  });

  // Audit 12-10 #12: only a 404 is "not here"; any other failure offers Retry.
  it("says it couldn't load the bug, with Retry, when reading it failed", () => {
    s.detailError = { status: 500 };
    renderAt("/product-hub/bugs/v2-9");
    expect(screen.getByRole("alert").textContent).toMatch(/Couldn't load this bug/);
    expect(screen.queryByText(/That bug isn't here/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(s.refetchFinding).toHaveBeenCalled();
  });

  it("is not open to people without the old Bugs tab's gate", () => {
    s.permissions = ["something_else"];
    renderAt("/product-hub/bugs/v2-9");
    expect(screen.getByText(/Bugs aren't open to you/)).toBeTruthy();
  });
});

describe("A report's way in (Home's Open the bug)", () => {
  it("opens the bug Bug Hunter made from the report", () => {
    s.findings = [finding("v2-7", { reportedBugId: "opp-7" })];
    renderAt("/product-hub/bugs/report/opp-7");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/bugs/v2-7");
  });

  it("says the report is saved until Bug Hunter has it", () => {
    s.report = { code: "OPP-8" };
    renderAt("/product-hub/bugs/report/opp-8");
    expect(screen.getByTestId("hub-bug-pending").textContent).toContain("OPP-8 is saved");
  });
});

describe("bug model", () => {
  it("splits the reporter's words from the labelled lines ally-be appends", () => {
    expect(splitReport("It broke.\n\nReported from: /x\nWhen: today")).toEqual({
      words: "It broke.",
      screen: "/x",
    });
    expect(splitReport("Line one.\n\nLine two, mine.")).toEqual({
      words: "Line one.\n\nLine two, mine.",
      screen: null,
    });
  });

  it("puts statuses on the six steps; a bug closed without a fix is on none", () => {
    expect(statusStep({ status: BugFindingStatus.NEW })).toBe(0);
    expect(statusStep({ status: BugFindingStatus.PENDING_APPROVAL })).toBe(2);
    expect(statusStep({ status: BugFindingStatus.PR_OPENED })).toBe(4);
    expect(statusStep({ status: BugFindingStatus.RELEASED })).toBe(5);
    expect(statusStep({ status: BugFindingStatus.REJECTED })).toBeNull();
  });
});
