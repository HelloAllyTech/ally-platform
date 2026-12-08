import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
    runsArgs: vi.fn(),
    runArgs: vi.fn(),
    itemsArgs: vi.fn(),
    start: mutation(),
    stop: mutation(),
    review: mutation(),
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
  for (const m of [api.start, api.stop, api.review]) m.fn.mockReset();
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
    expect(screen.getByRole("button", { name: "Bring them over" })).toBeDisabled();
    expect(screen.getByText("Comes in the cut-over")).toBeInTheDocument();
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

    fireEvent.change(screen.getByRole("combobox", { name: "Lands as" }), {
      target: { value: "not_started" },
    });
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
    fireEvent.change(screen.getByRole("combobox", { name: "Lands as" }), {
      target: { value: "closed" },
    });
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
