import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

// Every read is a query whose answer the test sets; every write is a mutation it records.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    runs: { current: [] as unknown[] },
    run: { current: null as unknown },
    page: { current: null as unknown },
    item: { current: null as unknown },
    imp: { current: undefined as unknown },
    importArgs: vi.fn(),
    runsArgs: vi.fn(),
    runArgs: vi.fn(),
    itemsArgs: vi.fn(),
    start: mutation(),
    stop: mutation(),
    review: mutation(),
    startImport: mutation(),
    stopImport: mutation(),
  };
});

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubOldRoadmap", () => ({
  OLD_ROADMAP_LANDINGS: ["idea", "opportunity", "not_started", "closed"],
  useGetOldRoadmapRunsQuery: (arg: unknown, opts: unknown) => {
    api.runsArgs(arg, opts);
    return {
      data: (opts as { skip?: boolean })?.skip ? undefined : api.runs.current,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useGetOldRoadmapRunQuery: (arg: unknown, opts: unknown) => {
    api.runArgs(arg, opts);
    return { data: api.run.current, isError: false, refetch: vi.fn() };
  },
  useGetOldRoadmapItemsQuery: (arg: unknown, opts: unknown) => {
    api.itemsArgs(arg, opts);
    return { data: api.page.current };
  },
  useGetOldRoadmapItemQuery: () => ({
    data: api.item.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useStartOldRoadmapRunMutation: api.start.hook,
  useStopOldRoadmapRunMutation: api.stop.hook,
  useReviewOldRoadmapItemMutation: api.review.hook,
  useGetOldRoadmapImportQuery: (arg: unknown, opts: unknown) => {
    api.importArgs(arg, opts);
    return { data: (opts as { skip?: boolean })?.skip ? undefined : api.imp.current };
  },
  useStartOldRoadmapImportMutation: api.startImport.hook,
  useStopOldRoadmapImportMutation: api.stopImport.hook,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { OldRoadmap, listDetail, pieceStatus } = await import("../settings/OldRoadmap");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const run = (over: Record<string, unknown> = {}) => ({
  id: "run-1",
  status: "done",
  model: "gpt-4o-mini",
  capUsd: 10,
  estimateUsd: 4,
  costUsd: 0.42,
  itemCount: 5,
  toGradeCount: 3,
  gradedCount: 3,
  createdAt: "2026-12-07T09:00:00Z",
  finishedAt: "2026-12-07T09:05:00Z",
  byLanding: {
    idea: { items: 2, leftOut: 0, graded: 2 },
    opportunity: { items: 1, leftOut: 0, graded: 1 },
    not_started: { items: 1, leftOut: 0, graded: 0 },
    closed: { items: 1, leftOut: 1, graded: 0 },
  },
  thinAndStale: 1,
  resumedFrom: null,
  resumable: false,
  resumableCount: 0,
  criteria: { met: 3, partlyMet: 1, total: 8 },
  ...over,
});

const listItem = (over: Record<string, unknown> = {}) => ({
  id: "item-1",
  code: "OPP-1",
  title: "Assign practice to a whole group",
  oldType: "idea",
  oldStage: "prioritised",
  oldPlanStage: null,
  oldReviewState: null,
  landing: "idea",
  overrideLanding: null,
  effectiveLanding: "idea",
  landingReason: "everything_else",
  graded: true,
  skipReason: null,
  leftOut: false,
  looksRight: false,
  questions: 2,
  met: 1,
  criteria: 3,
  ...over,
});

const detail = (over: Record<string, unknown> = {}) => ({
  ...listItem(),
  owner: { userId: 1, name: "Asha Rao" },
  typeKey: "feature",
  alsoMatched: [],
  costUsd: 0.1,
  sources: [],
  pendingQuestions: [
    {
      pieceKey: "case",
      criterionKey: "goal",
      label: "States the goal",
      to: { kind: "person", userId: 1, name: "Asha Rao" },
    },
    {
      pieceKey: "case",
      criterionKey: "measure",
      label: "Says how we'd know",
      to: { kind: "person", userId: 1, name: "Asha Rao" },
    },
  ],
  pieces: [
    {
      key: "case",
      name: "Opportunity case",
      requirement: "required",
      criteria: [
        {
          key: "who",
          label: "Names who it affects",
          required: true,
          evidenceRule: "answer",
          verdict: "met",
          evidence: [
            {
              sourceId: "description",
              kind: "answer",
              label: "Description",
              quote: "Trainers with large groups",
            },
          ],
          reason: null,
          note: null,
        },
        {
          key: "goal",
          label: "States the goal",
          required: true,
          evidenceRule: "answer",
          verdict: "partly_met",
          evidence: [
            { sourceId: "brief", kind: "answer", label: "Brief", quote: "Assign at once" },
          ],
          reason: null,
          note: "Needs an answer from the people who own it.",
        },
        {
          key: "measure",
          label: "Says how we'd know",
          required: true,
          evidenceRule: "answer",
          verdict: "missing",
          evidence: [],
          reason: "No success measure",
          note: null,
        },
      ],
    },
  ],
  ...over,
});

beforeEach(() => {
  api.runs.current = [];
  api.run.current = null;
  api.page.current = null;
  api.item.current = null;
  api.imp.current = undefined;
  api.importArgs.mockReset();
  for (const m of [api.start, api.stop, api.review, api.startImport, api.stopImport])
    m.fn.mockReset();
  api.runsArgs.mockReset();
  api.runArgs.mockReset();
  api.itemsArgs.mockReset();
  toast.error.mockReset();
});

const withRun = (r = run(), items = [listItem()], item = detail()) => {
  api.runs.current = [{ id: r.id }];
  api.run.current = r;
  api.page.current = { total: items.length, offset: 0, items };
  api.item.current = item;
};

describe("Old Roadmap: who can use it", () => {
  it("someone without Settings access sees one line, and nothing is read", () => {
    render(<OldRoadmap canEdit={false} />);
    expect(screen.getByTestId("old-roadmap-editors-only")).toBeInTheDocument();
    expect(api.runsArgs).toHaveBeenCalledWith(undefined, { skip: true });
    expect(screen.queryByRole("button", { name: "Check the old Roadmap" })).toBeNull();
  });
});

describe("Old Roadmap: before any check", () => {
  it("explains the check and its cap, and starts one only when pressed", async () => {
    api.start.fn.mockReturnValue(resolved({ runId: "run-1", estimateUsd: 2 }));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText(/costs at most \$10/)).toBeInTheDocument();
    expect(api.start.fn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Check the old Roadmap" }));
    await waitFor(() => expect(api.start.fn).toHaveBeenCalledTimes(1));
  });

  it("shows the server's reason when a check is refused (over the cap)", async () => {
    api.start.fn.mockReturnValue(
      rejected({ status: 400, data: { message: "This check could cost up to $12.00" } }),
    );
    render(<OldRoadmap canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Check the old Roadmap" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("This check could cost up to $12.00"),
    );
  });
});

describe("Old Roadmap: a finished check", () => {
  it("shows counts by landing, the list, the picked item's pieces with quotes, and its cost", () => {
    withRun();
    render(<OldRoadmap canEdit />);

    const counts = screen.getByTestId("old-roadmap-counts");
    expect(within(counts).getByText("items checked").previousSibling).toHaveTextContent("5");
    expect(within(counts).getByText("become Opportunities").previousSibling).toHaveTextContent("1");
    expect(within(counts).getByText("1 left out")).toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Old Roadmap items" });
    expect(within(list).getByText("was Prioritised · 2 questions to ask")).toBeInTheDocument();

    const piece = screen.getByTestId("old-roadmap-piece-case");
    expect(within(piece).getByText("1 of 3 met")).toBeInTheDocument();
    expect(within(piece).getByRole("img", { name: "Met" })).toBeInTheDocument();
    expect(
      within(piece).getByText("“Trainers with large groups” · Description"),
    ).toBeInTheDocument();
    expect(
      within(piece).getByText("Needs an answer from the people who own it."),
    ).toBeInTheDocument();
    expect(within(piece).getByText("No success measure")).toBeInTheDocument();
    expect(screen.getByText(/2 questions would go to Asha Rao/)).toBeInTheDocument();

    expect(screen.getByText("Bring over 4 items")).toBeInTheDocument();
    expect(screen.getByText(/Checking cost \$0\.42 for 5 items/)).toBeInTheDocument();
    // Until the copy's state has loaded, there is no button to press.
    expect(screen.queryByRole("button", { name: "Bring them over" })).toBeNull();
    expect(screen.queryByText("Comes in the cut-over")).toBeNull();
  });

  it("counts and filters Not started and Closed ideas, with no notes (HP10)", () => {
    withRun();
    render(<OldRoadmap canEdit />);
    const counts = screen.getByTestId("old-roadmap-counts");
    expect(within(counts).getByText("become Not started ideas: kept, nothing asked")).toBeTruthy();
    expect(within(counts).getByText("become Closed ideas: kept for reference")).toBeTruthy();
    expect(screen.queryByText(/note/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Closed 1" }));
    expect(api.itemsArgs).toHaveBeenLastCalledWith(
      { runId: "run-1", landing: "closed", offset: 0 },
      { pollingInterval: 0 },
    );
    fireEvent.click(screen.getByRole("button", { name: "Not started 1" }));
    expect(api.itemsArgs).toHaveBeenLastCalledWith(
      { runId: "run-1", landing: "not_started", offset: 0 },
      { pollingInterval: 0 },
    );
  });

  it("filters the list by landing", () => {
    withRun();
    render(<OldRoadmap canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Ideas 2" }));
    expect(api.itemsArgs).toHaveBeenLastCalledWith(
      { runId: "run-1", landing: "idea", offset: 0 },
      { pollingInterval: 0 },
    );
  });

  it("saves the owner's review: lands as, leave out, looks right", async () => {
    withRun();
    api.review.fn.mockReturnValue(resolved(detail()));
    render(<OldRoadmap canEdit />);

    await pickOption(screen.getByRole("combobox", { name: "Lands as" }), "Not started idea");
    await waitFor(() =>
      expect(api.review.fn).toHaveBeenLastCalledWith({
        runId: "run-1",
        itemId: "item-1",
        landsAs: "not_started",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Leave this one out" }));
    await waitFor(() =>
      expect(api.review.fn).toHaveBeenLastCalledWith({
        runId: "run-1",
        itemId: "item-1",
        leftOut: true,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Looks right" }));
    await waitFor(() =>
      expect(api.review.fn).toHaveBeenLastCalledWith({
        runId: "run-1",
        itemId: "item-1",
        looksRight: true,
      }),
    );
  });

  it("says why an app user's report was not sent to a model", () => {
    withRun(
      run(),
      [listItem({ graded: false, skipReason: "end_person_text", oldType: "bug" })],
      detail({
        graded: false,
        skipReason: "end_person_text",
        oldType: "bug",
        pieces: [],
        pendingQuestions: [],
      }),
    );
    render(<OldRoadmap canEdit />);
    expect(screen.getByText(/what end users write never goes to a model/)).toBeInTheDocument();
    expect(screen.queryByTestId("old-roadmap-piece-case")).toBeNull();
  });
});

describe("Old Roadmap: built or released work", () => {
  it("shows it as an Opportunity that isn't graded, and the owner can still move it", async () => {
    const built = {
      landing: "opportunity",
      effectiveLanding: "opportunity",
      landingReason: "released",
      oldStage: "released",
      graded: false,
      skipReason: "built",
    };
    withRun(run(), [listItem(built)], detail({ ...built, pieces: [], pendingQuestions: [] }));
    api.review.fn.mockReturnValue(resolved(detail({ ...built, overrideLanding: "closed" })));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText(/not checked: built work isn't graded/)).toBeInTheDocument();
    expect(screen.getByText(/already built or released/)).toBeInTheDocument();
    expect(screen.queryByTestId("old-roadmap-piece-case")).toBeNull();
    await pickOption(screen.getByRole("combobox", { name: "Lands as" }), "Closed idea");
    await waitFor(() =>
      expect(api.review.fn).toHaveBeenLastCalledWith({
        runId: "run-1",
        itemId: "item-1",
        landsAs: "closed",
      }),
    );
  });
});

describe("Old Roadmap: a running check", () => {
  it("shows progress and cost so far, re-reads while it runs, and stops on request", async () => {
    withRun(run({ status: "running", gradedCount: 1, costUsd: 0.05, finishedAt: null }));
    api.stop.fn.mockReturnValue(resolved(undefined));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText("Checked 1 of 3 · $0.05 so far")).toBeInTheDocument();
    expect(api.runArgs).toHaveBeenCalledWith("run-1", { pollingInterval: 4000 });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(api.stop.fn).toHaveBeenCalledWith("run-1"));
  });

  it("says a check stopped at the cost limit kept what it reached", () => {
    withRun(run({ status: "stopped_at_cap" }));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText(/Stopped at the cost limit/)).toBeInTheDocument();
    expect(api.runArgs).toHaveBeenCalledWith("run-1", { pollingInterval: 0 });
  });
});

describe("Old Roadmap: picking up an interrupted check", () => {
  it("a check that picked up from the last one says how many it took over", () => {
    withRun(
      run({
        status: "running",
        gradedCount: 184,
        toGradeCount: 482,
        resumedFrom: { runId: "run-0", graded: 184 },
      }),
    );
    render(<OldRoadmap canEdit />);
    expect(screen.getByTestId("old-roadmap-resumed")).toHaveTextContent(
      "Picks up from the last check: 184 already graded.",
    );
    expect(screen.getByText(/Checked 184 of 482/)).toBeInTheDocument();
  });

  it("an interrupted check says checking again picks up from it", () => {
    // 184 graded, but built work's grades no longer carry: only 40 would.
    withRun(run({ status: "interrupted", gradedCount: 184, resumable: true, resumableCount: 40 }));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText(/Cut off by a restart/)).toBeInTheDocument();
    expect(screen.getByTestId("old-roadmap-resumable")).toHaveTextContent(
      "Checking again picks up from here: 40 already graded",
    );
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
  });

  it("says nothing about picking up when Settings changed since", () => {
    withRun(run({ status: "interrupted", gradedCount: 184, resumable: false }));
    render(<OldRoadmap canEdit />);
    expect(screen.queryByTestId("old-roadmap-resumable")).toBeNull();
    expect(screen.queryByTestId("old-roadmap-resumed")).toBeNull();
  });
});

describe("Old Roadmap: helpers", () => {
  it("lists what checking found, or why it wasn't checked", () => {
    expect(listDetail(listItem({ questions: 0 }) as never)).toBe("was Prioritised · 1 of 3 met");
    expect(
      listDetail(
        listItem({
          graded: false,
          skipReason: "closed",
          oldStage: "archived",
          oldReviewState: "declined",
        }) as never,
      ),
    ).toBe("was Archived · Declined · not checked: Closed ideas aren't graded");
    expect(listDetail(listItem({ oldStage: "released", oldPlanStage: "measuring" }) as never)).toBe(
      "was Released · Measuring · 2 questions to ask",
    );
    // Moved off "idea" by the owner: it would ask nobody anything.
    expect(
      listDetail(
        listItem({ effectiveLanding: "not_started", overrideLanding: "not_started" }) as never,
      ),
    ).toBe("was Prioritised · 1 of 3 met");
  });

  it("calls a piece not started, met, or part met", () => {
    const piece = (verdicts: (string | null)[]) =>
      ({
        key: "p",
        name: "P",
        requirement: "required",
        criteria: verdicts.map((verdict, i) => ({ key: `c${i}`, verdict })),
      }) as never;
    expect(pieceStatus(piece(["missing", null])).text).toBe("Not started");
    expect(pieceStatus(piece(["met", "met"])).text).toBe("Met · would lock");
    expect(pieceStatus(piece(["met", "partly_met", "missing"])).text).toBe("1 of 3 met");
  });
});

const counts = (over: Record<string, number> = {}) => ({
  added: 0,
  updated: 0,
  closed: 0,
  regraded: 0,
  reused: 0,
  unchanged: 0,
  kept: 0,
  leftOut: 0,
  notReached: 0,
  failed: 0,
  ...over,
});
const refresh = (over: Record<string, unknown> = {}) => ({
  id: "ref-1",
  trigger: "manual",
  status: "done",
  model: "gpt-4o-mini",
  capUsd: 10,
  itemCount: 15,
  costUsd: 0.0014,
  counts: counts({ added: 15, regraded: 4, reused: 2, leftOut: 1 }),
  createdAt: "2026-12-08T09:00:00Z",
  updatedAt: "2026-12-08T09:01:00Z",
  finishedAt: "2026-12-08T09:01:00Z",
  ...over,
});
const importState = (over: Record<string, unknown> = {}) => ({
  imported: 0,
  latest: null,
  lastRefreshedAt: null,
  history: [],
  dailyRefresh: false,
  capUsd: 10,
  ...over,
});

describe("Old Roadmap: the copy into the Hub (chunk 10a)", () => {
  it("reads nothing for someone without Settings access", () => {
    render(<OldRoadmap canEdit={false} />);
    expect(api.importArgs).toHaveBeenCalledWith(undefined, expect.objectContaining({ skip: true }));
    expect(screen.queryByTestId("old-roadmap-import")).toBeNull();
  });

  it("before the first copy, brings the items over from the dry run's bar or the panel", async () => {
    withRun();
    api.imp.current = importState();
    api.startImport.fn.mockReturnValue(resolved({ refreshId: "ref-1" }));
    render(<OldRoadmap canEdit />);
    const panel = screen.getByTestId("old-roadmap-import");
    expect(within(panel).getByText("Nothing brought over yet")).toBeInTheDocument();
    expect(within(panel).getByText(/Refreshes only when someone presses Refresh/)).toBeTruthy();
    expect(within(panel).getByText(/stops at \$10\.00 of checking cost/)).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Bring them over" });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(api.startImport.fn).toHaveBeenCalledTimes(1));
  });

  it("offers no Bring them over before a dry run has finished (audit #8)", () => {
    api.imp.current = importState();
    const { unmount } = render(<OldRoadmap canEdit />);
    // No check yet: only the check is offered.
    expect(screen.queryByTestId("old-roadmap-import")).toBeNull();
    expect(screen.queryByRole("button", { name: "Bring them over" })).toBeNull();
    expect(screen.getByRole("button", { name: "Check the old Roadmap" })).toBeTruthy();
    unmount();
    // A check still running has nothing to review yet.
    api.runs.current = [{ id: "run-1", status: "running" }];
    render(<OldRoadmap canEdit />);
    expect(screen.queryByTestId("old-roadmap-import")).toBeNull();
    expect(screen.queryByRole("button", { name: "Bring them over" })).toBeNull();
  });

  it("after a copy, offers Refresh with the last time, counts and a cost under a cent", () => {
    withRun();
    api.imp.current = importState({
      imported: 15,
      latest: refresh(),
      lastRefreshedAt: "2026-12-08T09:01:00Z",
      history: [refresh()],
      dailyRefresh: true,
    });
    render(<OldRoadmap canEdit />);
    const panel = screen.getByTestId("old-roadmap-import");
    expect(
      within(panel).getByText("15 items in the Hub came from the old Roadmap"),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/Last refreshed .* · Done/)).toBeInTheDocument();
    const shown = within(screen.getByTestId("old-roadmap-import-counts"));
    expect(shown.getByText("Added").nextSibling?.textContent).toBe("15");
    expect(shown.getByText("Re-graded").nextSibling?.textContent).toBe("4");
    expect(shown.getByText("under $0.01")).toBeInTheDocument();
    expect(
      within(panel).getByText("2 grades reused from the dry run · 1 left out"),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/Refreshes every day/)).toBeTruthy();
    // Only the panel's Refresh: the dry run's bar no longer offers to bring them over.
    expect(screen.getByRole("button", { name: "Refresh from the old Roadmap" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bring them over" })).toBeNull();
  });

  it("shows progress while a refresh runs, re-reads it, and stops on request", async () => {
    withRun();
    api.imp.current = importState({
      imported: 5,
      latest: refresh({ status: "running", counts: counts({ added: 3, unchanged: 2 }) }),
    });
    api.stopImport.fn.mockReturnValue(resolved(undefined));
    render(<OldRoadmap canEdit />);
    expect(screen.getByText("Copying… 5 of 15")).toBeInTheDocument();
    expect(api.importArgs).toHaveBeenLastCalledWith(undefined, {
      skip: false,
      pollingInterval: 4000,
    });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(api.stopImport.fn).toHaveBeenCalledWith("ref-1"));
  });

  it("shows the server's reason when a refresh is refused", async () => {
    withRun();
    api.imp.current = importState({ imported: 3, latest: refresh() });
    api.startImport.fn.mockReturnValue(
      rejected({ data: { message: "A copy is already running." } }),
    );
    render(<OldRoadmap canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh from the old Roadmap" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("A copy is already running."));
  });
});
