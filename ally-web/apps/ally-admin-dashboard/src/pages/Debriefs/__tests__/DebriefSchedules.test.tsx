import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  schedules: vi.fn(),
  runs: vi.fn(),
  update: vi.fn(),
  features: [] as string[],
  permissions: ["system:access"] as string[],
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock(
  "@ally-ui-mono/ui-shared",
  async () =>
    (await import("../../../components/ally-guide/__tests__/uiSharedFakes")).uiSharedFakes,
);
vi.mock("sonner", () => ({
  toast: { error: (m: string) => h.toastError(m), success: (m: string) => h.toastSuccess(m) },
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetDebriefSchedulesQuery: () => h.schedules(),
  useGetDebriefScheduleRunsQuery: (_a: unknown, o: { skip?: boolean }) =>
    o?.skip ? { data: undefined } : h.runs(),
  useUpdateDebriefScheduleMutation: () => [h.update, { isLoading: false }],
  // The rest of the settings page, quiet.
  useGetDebriefSettingsQuery: () => ({ data: undefined }),
  useUpdateDebriefSettingsMutation: () => [vi.fn(), { isLoading: false }],
  useAcceptDebriefBaselineMutation: () => [vi.fn(), { isLoading: false }],
  useRunDebriefBaselineMutation: () => [vi.fn(), { isLoading: false }],
  useGetDebriefOverviewQuery: () => ({ data: undefined }),
  useGetDebriefTenantsQuery: () => ({ data: [] }),
  useSetDebriefTenantLiveMutation: () => [vi.fn(), { isLoading: false }],
  useSetDebriefTenantRegionMutation: () => [vi.fn(), { isLoading: false }],
  useSetDebriefTenantProvidersMutation: () => [vi.fn(), { isLoading: false }],
  useEmergencyStopDebriefTenantMutation: () => [vi.fn(), { isLoading: false }],
  useSetDebriefBudgetsMutation: () => [vi.fn(), { isLoading: false }],
  useGetDebriefMeQuery: () => ({ data: undefined }),
  useGetDebriefAutonomyQuery: () => ({ data: undefined }),
  useSetDebriefOrgAutonomyMutation: () => [vi.fn(), { isLoading: false }],
  useGetDebriefPinnedRulesQuery: () => ({ data: { rules: [] } }),
}));
vi.mock("react-redux", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSelector: (pick: (state: unknown) => unknown) =>
    pick({ user: { permissions: h.permissions, features: h.features } }),
}));
vi.mock("@components/context-collection-link", () => ({
  ContextCollectionLink: () => <div />,
}));

// eslint-disable-next-line import/first
import { en, FeatureToggleKey, Permissions } from "@constants";
// eslint-disable-next-line import/first
import { MemoryRouter } from "react-router-dom";

// eslint-disable-next-line import/first
import { DebriefSettingsPage } from "../settings/DebriefSettingsPage";
// eslint-disable-next-line import/first
import { SchedulesSection } from "../settings/SchedulesSection";

const s = en.debriefs.settingsPage.schedules;

const job = (over: Record<string, unknown>) => ({
  frequency: "daily",
  time: "05:35",
  weekday: null,
  monthDay: null,
  enabled: true,
  locked: false,
  options: ["1min", "60min", "6h", "daily"],
  learningBudget: false,
  runCostUsd: null,
  nextRunAt: "2026-11-13T00:05:00Z",
  running: false,
  lastRun: null,
  ...over,
});

const VIEW = {
  timezone: "Asia/Kolkata",
  jobs: [
    job({
      key: "debrief-agent-drain",
      frequency: "5min",
      time: null,
      locked: true,
      options: ["1min", "5min", "15min"],
      nextRunAt: "2026-11-12T10:10:00Z",
      lastRun: {
        trigger: "schedule",
        startedAt: "2026-11-12T10:05:00Z",
        durationMs: 800,
        result: "ok",
        summary: "0 started",
        error: null,
      },
    }),
    job({
      key: "debrief-pm-agent-expiry",
      lastRun: {
        trigger: "schedule",
        startedAt: "2026-11-12T00:05:00Z",
        durationMs: 300,
        result: "failed",
        summary: null,
        error: "db timeout",
      },
    }),
    job({
      key: "debrief-pm-agent",
      frequency: "weekly",
      time: "07:30",
      weekday: 1,
      options: ["daily", "weekly", "2weeks"],
      learningBudget: true,
      runCostUsd: 0.84,
      nextRunAt: "2026-11-16T02:00:00Z",
    }),
  ],
};

const RUNS = {
  page: 1,
  pageSize: 20,
  total: 2,
  runs: [
    {
      id: "r2",
      key: "debrief-pm-agent",
      trigger: "config_change",
      by: { id: 3, name: "Asha" },
      startedAt: "2026-11-12T09:00:00Z",
      durationMs: null,
      result: "ok",
      summary: null,
      error: null,
      change: {
        before: { frequency: "weekly", time: "07:30", weekday: 1, monthDay: null, enabled: true },
        after: { frequency: "daily", time: "07:30", weekday: null, monthDay: null, enabled: true },
      },
    },
    {
      id: "r1",
      key: "debrief-pm-agent-expiry",
      trigger: "schedule",
      by: null,
      startedAt: "2026-11-12T00:05:00Z",
      durationMs: 1200,
      result: "ok",
      summary: "3 approvals expired",
      error: null,
      change: null,
    },
  ],
};

const resolves = (v: unknown = {}) => ({ unwrap: () => Promise.resolve(v) });

beforeEach(() => {
  vi.clearAllMocks();
  h.features = [];
  h.permissions = ["system:access"];
  h.schedules.mockReturnValue({ data: VIEW });
  h.runs.mockReturnValue({ data: RUNS });
  h.update.mockImplementation(() => resolves());
});

const page = (hash = "") =>
  render(
    <MemoryRouter initialEntries={[`/debriefs/settings${hash}`]}>
      <DebriefSettingsPage />
    </MemoryRouter>,
  );

describe("Settings › Schedules: engineering only", () => {
  it("has no Schedules item or section without the debrief_schedules toggle", () => {
    page();
    expect(screen.queryByRole("link", { name: s.columns.job })).toBeNull();
    // More holds only the tabs that overflow below lg (it is hidden at lg and up): no Schedules.
    fireEvent.keyDown(screen.getByRole("button", { name: en.debriefs.settingsPage.more }), {
      key: "Enter",
    });
    expect(
      within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map(i => i.textContent),
    ).toEqual([
      en.debriefs.settingsPage.nav.weights,
      en.debriefs.settingsPage.nav.pinned,
      en.debriefs.settingsPage.nav.learner,
      en.debriefs.settingsPage.nav.clinical,
      en.debriefs.settingsPage.nav.progress,
      en.debriefs.settingsPage.nav.agents,
    ]);
    expect(screen.queryByText(en.debriefs.settingsPage.nav.schedules)).toBeNull();
    expect(screen.queryByTestId("schedules-table")).toBeNull();
  });

  it("a #schedules link without the toggle opens Organisations instead", () => {
    page("#schedules");
    expect(screen.queryByTestId("schedules-table")).toBeNull();
    expect(screen.getByTestId("settings-section-orgs")).toBeInTheDocument();
  });

  it("with it, More offers Schedules, which opens as its own view", () => {
    h.features = ["debrief_schedules"];
    page();
    expect(screen.queryByTestId("schedules-table")).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: en.debriefs.settingsPage.more }), {
      key: "Enter",
    });
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map(i => i.textContent),
    ).toEqual([
      en.debriefs.settingsPage.nav.weights,
      en.debriefs.settingsPage.nav.pinned,
      en.debriefs.settingsPage.nav.learner,
      en.debriefs.settingsPage.nav.clinical,
      en.debriefs.settingsPage.nav.progress,
      en.debriefs.settingsPage.nav.schedules,
      en.debriefs.settingsPage.nav.agents,
    ]);
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: en.debriefs.settingsPage.nav.schedules }),
    );
    expect(screen.getByTestId("schedules-table")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^settings-section-/)).toHaveLength(1);
    expect(screen.queryByTestId("settings-section-orgs")).toBeNull();
  });

  it("a #schedules link opens it with the toggle", () => {
    h.features = ["debrief_schedules"];
    page("#schedules");
    expect(screen.getByTestId("schedules-table")).toBeInTheDocument();
  });

  it("More also links to the guidance in the Context Library for people it admits", () => {
    h.features = [FeatureToggleKey.CONTEXT_LIBRARY];
    h.permissions = [Permissions.VIEW_CONTEXT_LIBRARY];
    page();
    fireEvent.keyDown(screen.getByRole("button", { name: en.debriefs.settingsPage.more }), {
      key: "Enter",
    });
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map(i => i.textContent)).toEqual([
      en.debriefs.settingsPage.nav.weights,
      en.debriefs.settingsPage.nav.pinned,
      en.debriefs.settingsPage.nav.learner,
      en.debriefs.settingsPage.nav.clinical,
      en.debriefs.settingsPage.nav.progress,
      en.debriefs.settingsPage.nav.agents,
      en.debriefs.settingsPage.guidanceLink,
    ]);
  });
});

describe("Schedules table", () => {
  it("names each job, never its id; locked jobs are always on; last and next run", () => {
    // The next run (Mon 16 Nov) reads as a day name only while it is in the future.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-12T00:00:00Z"));
    render(<SchedulesSection />);
    const rows = screen.getAllByTestId("schedule-row");
    expect(rows).toHaveLength(3);
    expect(screen.queryByText(/debrief-agent-drain/)).toBeNull();
    const drain = rows[0];
    expect(within(drain).getByText(s.jobs["debrief-agent-drain"].name)).toBeInTheDocument();
    expect(within(drain).getByText(s.alwaysOn)).toBeInTheDocument();
    expect(within(drain).queryByRole("switch")).toBeNull();
    expect(within(drain).getByText(s.result.ok)).toBeInTheDocument();
    expect(within(drain).getByText(/0 started/)).toBeInTheDocument();
    const expiry = rows[1];
    expect(within(expiry).getByRole("switch")).toBeChecked();
    expect(within(expiry).getByText(s.result.failed)).toBeInTheDocument();
    expect(within(expiry).getByText(/db timeout/)).toBeInTheDocument();
    // Mon 16 Nov 02:00 UTC = 07:30 India time
    expect(within(rows[2]).getByText("Mon 07:30")).toBeInTheDocument();
    expect(within(rows[2]).getByText("16 Nov 07:30")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /run now/i })).toBeNull();
    vi.useRealTimers();
  });

  it("a job that calls no model saves a frequency change at once", async () => {
    render(<SchedulesSection />);
    await pickOption(
      screen.getByRole("combobox", { name: s.oftenLabel(s.jobs["debrief-pm-agent-expiry"].name) }),
      s.frequency["1min"],
    );
    await waitFor(() =>
      expect(h.update).toHaveBeenCalledWith({ key: "debrief-pm-agent-expiry", frequency: "1min" }),
    );
    expect(screen.queryByText(s.budgetBody)).toBeNull();
  });

  it("the Debrief PM agent's frequency asks to confirm, with the spend effect, then saves confirmed", async () => {
    render(<SchedulesSection />);
    const name = s.jobs["debrief-pm-agent"].name;
    await pickOption(screen.getByRole("combobox", { name: s.oftenLabel(name) }), s.frequency.daily);
    expect(h.update).not.toHaveBeenCalled();
    expect(screen.getByText(s.budgetBody)).toBeInTheDocument();
    // 0.84 × 30/7 ≈ $3.60 a month now; 0.84 × 30 = $25.20 after
    expect(screen.getByTestId("schedule-budget-estimate").textContent).toMatch(/3\.60.*25\.20/);
    fireEvent.click(screen.getByRole("button", { name: s.budgetConfirm }));
    await waitFor(() =>
      expect(h.update).toHaveBeenCalledWith({
        key: "debrief-pm-agent",
        frequency: "daily",
        confirmBudget: true,
      }),
    );
  });

  it("switching a job off saves it", async () => {
    render(<SchedulesSection />);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    await waitFor(() =>
      expect(h.update).toHaveBeenCalledWith({ key: "debrief-pm-agent-expiry", enabled: false }),
    );
  });

  it("run history: runs and schedule changes (who, what)", () => {
    render(<SchedulesSection />);
    const details = screen.getByTestId("schedule-history") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    const rows = screen.getAllByTestId("schedule-history-row");
    expect(rows[0].textContent).toContain(s.changed);
    expect(rows[0].textContent).toContain("How often: Weekly → Daily");
    expect(rows[0].textContent).toContain("by Asha");
    expect(rows[1].textContent).toContain("3 approvals expired");
    expect(rows[1].textContent).toContain(s.jobs["debrief-pm-agent-expiry"].name);
  });
});
