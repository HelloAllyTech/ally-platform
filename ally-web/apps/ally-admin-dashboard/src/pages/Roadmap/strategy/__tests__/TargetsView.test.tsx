import "@constants";
import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import type { StrategyTargetOrg, StrategyTargetsSummary } from "@types";

const h = vi.hoisted(() => ({
  summary: { current: undefined as unknown },
  summaryArgs: [] as unknown[],
  list: { current: { items: [], total: 0, page: 1, pageSize: 50 } as unknown },
  listArgs: [] as unknown[],
  importTargets: vi.fn(),
  setFocus: vi.fn(),
  research: vi.fn(),
  remove: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), h.toast) }));
vi.mock("@api", () => ({
  baseAPI: { util: { invalidateTags: vi.fn(() => ({ type: "noop" })) } },
  useGetStrategyTargetsSummaryQuery: (_arg: unknown, options: unknown) => {
    h.summaryArgs.push(options);
    return { data: h.summary.current, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useGetStrategyTargetsQuery: (arg: unknown) => {
    h.listArgs.push(arg);
    return {
      data: h.list.current,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useImportStrategyTargetsMutation: () => [h.importTargets, { isLoading: false }],
  useSetStrategyTargetsFocusMutation: () => [h.setFocus, { isLoading: false }],
  useResearchStrategyTargetsMutation: () => [h.research, { isLoading: false }],
  useRemoveStrategyTargetsMutation: () => [h.remove, { isLoading: false }],
}));

import { TargetsView } from "../components/targets/TargetsView";
import { copy } from "../copy";

const t = copy.targets;

const ok = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) });
const fail = (message: string) => ({ unwrap: () => Promise.reject({ data: { message } }) });

const summaryOf = (overrides: Partial<StrategyTargetsSummary> = {}): StrategyTargetsSummary => ({
  total: 2143,
  sorted: 2100,
  researched: 40,
  focusCount: 0,
  focusResearched: 0,
  segments: {
    orgType: [
      { key: "crisis_line", count: 312 },
      { key: "counselling", count: 280 },
    ],
    region: [{ key: "south_asia", count: 400 }],
    sizeBand: [{ key: "small", count: 900 }],
    trainsCounsellors: [{ key: "yes", count: 700 }],
  },
  focus: null,
  recommendation: null,
  research: {
    available: true,
    share: 0.25,
    capUsd: 50,
    spentUsd: 3.2,
    leftUsd: 46.8,
    blockedReason: null,
  },
  activeRun: null,
  lastRun: null,
  lastImport: null,
  canSeeContacts: false,
  ...overrides,
});

const orgOf = (overrides: Partial<StrategyTargetOrg> = {}): StrategyTargetOrg => ({
  id: "o1",
  name: "Calm Line",
  website: "https://calmline.example.org",
  country: "India",
  orgType: "crisis_line",
  region: "south_asia",
  sizeBand: "medium",
  trainsCounsellors: "yes",
  sortNote: "A national helpline run by volunteers.",
  fitScore: 82,
  fitNote: "Trains 300 volunteers a year; a strong fit.",
  fitSources: [{ title: "About us", url: "https://calmline.example.org/about" }],
  researchStatus: "done",
  researchedAt: "2026-12-04T10:00:00Z",
  inFocus: true,
  knownContact: true,
  ...overrides,
});

const csv = (name = "orgs.csv", type = "text/csv", size?: number) => {
  const file = new File(["Organisation,Website\nCalm Line,calmline.example.org"], name, { type });
  if (size !== undefined) Object.defineProperty(file, "size", { value: size });
  return file;
};

const pickFile = (file: File) =>
  fireEvent.change(screen.getByTestId("targets-upload-file"), { target: { files: [file] } });

describe("Strategy → Targets", () => {
  beforeEach(() => {
    h.summary.current = summaryOf();
    h.list.current = { items: [], total: 0, page: 1, pageSize: 50 };
    h.summaryArgs.length = 0;
    h.listArgs.length = 0;
    for (const fn of [h.importTargets, h.setFocus, h.research, h.remove]) fn.mockReset();
    h.toast.success.mockReset();
    h.toast.error.mockReset();
  });

  it("explains the list and offers an upload when there is none", () => {
    h.summary.current = summaryOf({ total: 0, sorted: 0, researched: 0 });
    render(<TargetsView />);
    expect(screen.getByRole("heading", { name: t.emptyTitle })).toBeInTheDocument();
    expect(screen.getByText(t.emptyColumns)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.upload })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t.table })).toBeNull();
  });

  it("previews an upload, shows the dropped people columns, then adds it", async () => {
    h.summary.current = summaryOf({ total: 0, sorted: 0, researched: 0 });
    const columns = {
      name: "Organisation",
      website: "Website",
      country: null,
      kept: ["Focus area"],
      dropped: ["Contact email", "Director"],
    };
    h.importTargets
      .mockReturnValueOnce(
        ok({
          dryRun: true,
          importId: null,
          rowCount: 120,
          added: 110,
          merged: 7,
          skipped: 3,
          columns,
          sortQueued: false,
          reason: null,
        }),
      )
      .mockReturnValueOnce(
        ok({
          dryRun: false,
          importId: "i1",
          rowCount: 120,
          added: 110,
          merged: 7,
          skipped: 3,
          columns,
          sortQueued: true,
          reason: null,
        }),
      );
    render(<TargetsView />);
    const file = csv();
    pickFile(file);

    const preview = await screen.findByRole("region", { name: t.previewTitle("orgs.csv") });
    expect(h.importTargets).toHaveBeenLastCalledWith({ file, dryRun: true });
    expect(within(preview).getByText(t.previewRows(120, 110, 7, 3))).toBeInTheDocument();
    expect(within(preview).getByText("Contact email, Director")).toBeInTheDocument();
    expect(within(preview).getByText(t.droppedNote)).toBeInTheDocument();
    expect(within(preview).getByText("Focus area")).toBeInTheDocument();
    // The country column was not found.
    expect(within(preview).getByText(t.notFound)).toBeInTheDocument();

    fireEvent.click(within(preview).getByRole("button", { name: t.confirm }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith(t.added(110)));
    expect(h.importTargets).toHaveBeenLastCalledWith({ file, dryRun: false });
    expect(screen.queryByRole("region", { name: t.previewTitle("orgs.csv") })).toBeNull();
  });

  it("says why sorting has not started when the server gives a reason", async () => {
    const result = {
      dryRun: false,
      importId: "i1",
      rowCount: 2,
      added: 2,
      merged: 0,
      skipped: 0,
      columns: { name: "Name", website: null, country: null, kept: [], dropped: [] },
      sortQueued: false,
      reason: "The agent is paused.",
    };
    h.importTargets
      .mockReturnValueOnce(ok({ ...result, dryRun: true }))
      .mockReturnValueOnce(ok(result));
    render(<TargetsView />);
    pickFile(csv());
    const preview = await screen.findByRole("region", { name: t.previewTitle("orgs.csv") });
    expect(within(preview).getByText(t.noDropped)).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: t.confirm }));
    await waitFor(() =>
      expect(h.toast.success).toHaveBeenCalledWith(t.addedNotSorting(2, "The agent is paused.")),
    );
  });

  it("refuses a file that is not a CSV or is too big, without sending it", () => {
    render(<TargetsView />);
    pickFile(csv("orgs.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
    // Carbon's search box carries an empty alert region of its own, so find the message by text.
    expect(screen.getByText(t.notCsv)).toHaveAttribute("role", "alert");
    pickFile(csv("big.csv", "text/csv", 6 * 1024 * 1024));
    expect(screen.getByText(t.tooBig)).toHaveAttribute("role", "alert");
    expect(h.importTargets).not.toHaveBeenCalled();
  });

  it("shows the server's message when the file is refused", async () => {
    h.importTargets.mockReturnValueOnce(fail("Add a column called Organisation or Name."));
    render(<TargetsView />);
    pickFile(csv());
    expect(await screen.findByText("Add a column called Organisation or Name.")).toHaveAttribute(
      "role",
      "alert",
    );
  });

  it("shows the totals, the run under way and the segments", () => {
    h.summary.current = summaryOf({
      activeRun: { id: "r1", kind: "targets_sort", status: "running", startedAt: null },
    });
    render(<TargetsView />);
    expect(screen.getByText(t.totals(2143, 2100, 40))).toBeInTheDocument();
    expect(screen.getByText(t.run.targets_sort)).toBeInTheDocument();
    const byType = screen.getByRole("list", { name: t.byType });
    expect(within(byType).getByText(t.orgType.crisis_line)).toBeInTheDocument();
    expect(within(byType).getByText("312")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: t.byRegion })).toHaveTextContent(t.region.south_asia);
  });

  it("polls the summary every 30 s only while a target run is active", () => {
    const { rerender } = render(<TargetsView />);
    const last = () =>
      h.summaryArgs[h.summaryArgs.length - 1] as {
        pollingInterval: number;
        skipPollingIfUnfocused: boolean;
      };
    expect(last().pollingInterval).toBe(0);
    h.summary.current = summaryOf({
      activeRun: { id: "r1", kind: "targets_research", status: "running", startedAt: null },
    });
    rerender(<TargetsView />);
    expect(last().pollingInterval).toBe(30_000);
    expect(last().skipPollingIfUnfocused).toBe(true);
  });

  it("offers the agent's suggested focus and saves it in one click", async () => {
    h.summary.current = summaryOf({
      recommendation: {
        orgType: "crisis_line",
        trainsCounsellors: "yes",
        reason: "They train volunteers every year, which is what Ally does best.",
        count: 312,
        at: "2026-12-04T10:00:00Z",
      },
    });
    h.setFocus.mockReturnValue(ok(summaryOf()));
    render(<TargetsView />);
    expect(screen.getByText(t.focusNone)).toBeInTheDocument();
    expect(screen.getByText(t.suggestionCount(312))).toBeInTheDocument();
    expect(
      screen.getByText("They train volunteers every year, which is what Ally does best."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.useSuggestion }));
    await waitFor(() =>
      expect(h.setFocus).toHaveBeenCalledWith({
        focus: { orgType: "crisis_line", trainsCounsellors: "yes" },
      }),
    );
    expect(h.toast.success).toHaveBeenCalledWith(t.focusSaved);
  });

  it("saves a picked focus and can stop research", async () => {
    h.summary.current = summaryOf({ focus: { region: "africa" }, focusCount: 90 });
    h.setFocus.mockReturnValue(ok(summaryOf()));
    render(<TargetsView />);
    expect(screen.getByText(t.focusNow(t.region.africa, 90))).toBeInTheDocument();
    // Unchanged: nothing to save.
    expect(screen.getByRole("button", { name: t.saveFocus })).toBeDisabled();
    await pickOption("strategy-targets-focus-type", t.orgType.counselling);
    fireEvent.click(screen.getByRole("button", { name: t.saveFocus }));
    await waitFor(() =>
      expect(h.setFocus).toHaveBeenCalledWith({
        focus: { orgType: "counselling", region: "africa" },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: t.clearFocus }));
    await waitFor(() => expect(h.setFocus).toHaveBeenLastCalledWith({ focus: null }));
  });

  it("needs at least one focus field, and never offers an unknown region", async () => {
    h.summary.current = summaryOf({ focus: null });
    render(<TargetsView />);
    expect(screen.getByRole("button", { name: t.saveFocus })).toBeDisabled();
    expect(screen.getByText(t.focusPickOne)).toBeInTheDocument();
    const region = document.getElementById("strategy-targets-focus-region") as HTMLElement;
    // Open the select and read what a person is offered.
    await userEvent.click(region);
    const offered = (await screen.findAllByRole("option")).map(o => o.textContent);
    expect(offered).toContain(t.region.africa);
    expect(offered).not.toContain(t.region.unknown);
    await userEvent.click(screen.getByRole("option", { name: t.region.africa }));
    expect(screen.getByRole("button", { name: t.saveFocus })).toBeEnabled();
    expect(screen.queryByText(t.focusPickOne)).not.toBeInTheDocument();
  });

  it("shows research spend against its share, and why it is not running", () => {
    h.summary.current = summaryOf({
      focus: { orgType: "crisis_line" },
      focusCount: 312,
      focusResearched: 25,
      research: {
        available: true,
        share: 0.25,
        capUsd: 50,
        spentUsd: 3.2,
        leftUsd: 46.8,
        blockedReason: "Research waits until the hourly run.",
      },
    });
    render(<TargetsView />);
    expect(screen.getByText(t.researchSpend("$3.20", "$50.00"))).toBeInTheDocument();
    expect(screen.getByText(t.researchProgress(25, 312))).toBeInTheDocument();
    expect(screen.getByText("Research waits until the hourly run.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.researchNow })).toBeEnabled();
  });

  it("explains that research needs an Anthropic key, and needs a focus", () => {
    h.summary.current = summaryOf({
      research: { ...summaryOf().research, available: false },
    });
    const { unmount } = render(<TargetsView />);
    expect(screen.getByText(t.researchUnavailable)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.researchNow })).toBeDisabled();
    unmount();
    h.summary.current = summaryOf();
    render(<TargetsView />);
    expect(screen.getByText(t.needsFocus)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.researchNow })).toBeDisabled();
  });

  it("says why research did not start", async () => {
    h.summary.current = summaryOf({ focus: { orgType: "crisis_line" }, focusCount: 312 });
    h.research.mockReturnValue(
      ok({ queued: false, runId: null, reason: "This month's research share is used up." }),
    );
    render(<TargetsView />);
    fireEvent.click(screen.getByRole("button", { name: t.researchNow }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      t.researchNotQueued("This month's research share is used up."),
    );
  });

  it("hides the known contact column from someone who cannot see Contacts", () => {
    h.list.current = { items: [orgOf()], total: 1, page: 1, pageSize: 50 };
    render(<TargetsView />);
    expect(screen.queryByRole("columnheader", { name: new RegExp(t.colContact) })).toBeNull();
  });

  it("shows known contacts, links the website safely and opens the fit note", () => {
    h.summary.current = summaryOf({ canSeeContacts: true });
    h.list.current = { items: [orgOf()], total: 1, page: 1, pageSize: 50 };
    render(<TargetsView />);
    expect(
      screen.getByRole("columnheader", { name: new RegExp(t.colContact) }),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: t.website("Calm Line") });
    expect(link).toHaveAttribute("href", "https://calmline.example.org");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(t.fitScore(82))).toBeInTheDocument();
    const row = link.closest("tr") as HTMLElement;
    expect(within(row).getByText(t.contactYes)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t.detailsLabel("Calm Line") }));
    expect(screen.getByText("Trains 300 volunteers a year; a strong fit.")).toBeInTheDocument();
    const source = screen.getByRole("link", { name: "About us" });
    expect(source).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("filters, searches and pages the list through the query", async () => {
    h.summary.current = summaryOf({ focus: { orgType: "crisis_line" } });
    h.list.current = { items: [orgOf()], total: 120, page: 1, pageSize: 50 };
    render(<TargetsView />);
    expect(screen.getByText(t.showing(1, 50, 120))).toBeInTheDocument();
    // The select is driven with real timers; only the search debounce below needs fake ones.
    await pickOption(screen.getByLabelText(t.regionLabel), t.region.europe);
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByLabelText(t.inFocusOnly));
      fireEvent.change(screen.getByLabelText(t.search), { target: { value: " calm " } });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      fireEvent.click(screen.getByRole("button", { name: t.next }));
      expect(h.listArgs[h.listArgs.length - 1]).toEqual({
        sort: "fit",
        region: "europe",
        inFocus: true,
        q: "calm",
        page: 2,
        pageSize: 50,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes the whole list only after confirming", async () => {
    h.remove.mockReturnValue(ok({ removed: 2143 }));
    render(<TargetsView />);
    fireEvent.click(screen.getByRole("button", { name: t.remove }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(t.removeBody(2143))).toBeInTheDocument();
    expect(h.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: t.remove }));
    await waitFor(() => expect(h.remove).toHaveBeenCalled());
    expect(h.toast.success).toHaveBeenCalledWith(t.removed);
  });
});
