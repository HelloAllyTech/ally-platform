import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockRuns = vi.fn();
const mockRun = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // The run review's rating controls (LineRating.tsx): no ratings yet.
  useGetRoleplayLabRunRatingsQuery: () => ({ data: { ref: "", lines: [], turns: [] } }),
  useRateRoleplayLabLineMutation: () => [vi.fn(), { isLoading: false }],
  useLabelRoleplayLabTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetRoleplayLabRoleplaysQuery: () => ({
    data: { roleplays: [{ id: "priya-exam-anxiety", code: "LAB-001", title: "Priya" }] },
  }),
  useGetRoleplayLabRunsQuery: (filter: unknown) => mockRuns(filter),
  useGetRoleplayLabRunQuery: (ref: string) => mockRun(ref),
  useAddRoleplayLabFeedbackMutation: () => [vi.fn(), { isLoading: false }],
  useAddRoleplayLabCommentMutation: () => [vi.fn(), { isLoading: false }],
}));

import { RunDetail, RunsList } from "../RunsView";

const summary = {
  id: "r12",
  ref: "LAB-001-R12",
  runNumber: 12,
  roleplayId: "priya-exam-anxiety",
  roleplayCode: "LAB-001",
  roleplayTitle: "Priya, the night before a mock test",
  roleplayVersion: "0.1.0",
  language: "en",
  playedBy: { id: 7, name: "Asha" },
  startedAt: "2026-12-01T10:00:00.000Z",
  endedAt: "2026-12-01T10:04:05.000Z",
  durationS: 245,
  endReason: "player_left",
  hasLog: true,
  feedbackCount: 2,
  averageRating: 4.5,
  commentCount: 3,
};

describe("RunsList", () => {
  beforeEach(() => {
    mockRuns.mockReset();
  });

  it("lists runs with their reference, player, length, ending and feedback", async () => {
    mockRuns.mockReturnValue({ data: { runs: [summary], nextBefore: null }, isLoading: false });
    const onOpen = vi.fn();
    render(<RunsList code="" mine={false} onFilter={vi.fn()} onOpen={onOpen} />);

    expect(screen.getByText("Asha")).toBeInTheDocument();
    expect(screen.getByText("4:05")).toBeInTheDocument();
    expect(screen.getByText("Player left")).toBeInTheDocument();
    expect(screen.getByText("2 · 4.5/5")).toBeInTheDocument();
    expect(screen.getByText("3 comments")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open LAB-001-R12" }));
    expect(onOpen).toHaveBeenCalledWith("LAB-001-R12");
  });

  it("says when a run has no log and no feedback", () => {
    mockRuns.mockReturnValue({
      data: {
        runs: [
          {
            ...summary,
            hasLog: false,
            feedbackCount: 0,
            averageRating: null,
            commentCount: 0,
            playedBy: null,
          },
        ],
        nextBefore: null,
      },
      isLoading: false,
    });
    render(<RunsList code="" mine={false} onFilter={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText("No log")).toBeInTheDocument();
    expect(screen.getByText("None yet")).toBeInTheDocument();
    expect(screen.getByText("A former user")).toBeInTheDocument();
  });

  it("loads older runs page by page", async () => {
    mockRuns.mockImplementation(({ before }: { before?: number }) =>
      before
        ? { data: { runs: [{ ...summary, id: "r3", ref: "LAB-001-R3" }], nextBefore: null } }
        : { data: { runs: [summary], nextBefore: 12 } },
    );
    render(<RunsList code="LAB-001" mine onFilter={vi.fn()} onOpen={vi.fn()} />);
    expect(mockRuns).toHaveBeenCalledWith({ code: "LAB-001", mine: true, before: undefined });

    await userEvent.click(screen.getByRole("button", { name: "Show older runs" }));
    expect(mockRuns).toHaveBeenCalledWith({ code: "LAB-001", mine: true, before: 12 });
    expect(screen.getByRole("button", { name: "Open LAB-001-R3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older runs" })).not.toBeInTheDocument();
  });

  it("filters by roleplay code", async () => {
    mockRuns.mockReturnValue({ data: { runs: [], nextBefore: null }, isLoading: false });
    const onFilter = vi.fn();
    render(<RunsList code="" mine={false} onFilter={onFilter} onOpen={vi.fn()} />);
    expect(screen.getByText(/No runs yet/)).toBeInTheDocument();
    await pickOption(screen.getByRole("combobox", { name: "Roleplay" }), /^LAB-001/);
    expect(onFilter).toHaveBeenCalledWith({ code: "LAB-001", mine: false });
  });
});

describe("RunDetail", () => {
  it("shows the saved conversation with its comments, agent activity and every piece of feedback", () => {
    mockRun.mockReturnValue({
      data: {
        ...summary,
        transcript: [
          { seq: 1, t: 1, speaker: "character", text: "Hello?", interrupted: false },
          { seq: 2, t: 3, speaker: "player", text: "I'm here.", interrupted: false },
        ],
        activity: [
          { seq: 1, t: 2, agent: "mind", kind: "appraisal", text: "Felt heard", data: {} },
        ],
        report: null,
        voice: { source: "override", id: "v1", name: "Maya", provider: "deepgram" },
        trimmed: { transcript: 3 },
        feedback: [
          {
            id: "f1",
            runId: "r12",
            rating: 2,
            whatWorked: "Voice",
            whatToChange: "Opens up too fast",
            createdAt: "2026-12-01T10:10:00.000Z",
            by: { id: 7, name: "Asha" },
          },
        ],
        comments: [
          {
            id: "c1",
            runId: "r12",
            startSeq: 1,
            startOffset: 0,
            endSeq: 1,
            endOffset: 5,
            quote: "Hello",
            speaker: "character",
            body: "Too flat for someone this anxious",
            createdAt: "2026-12-01T10:11:00.000Z",
            by: { id: 8, name: "Ravi" },
          },
        ],
      },
      isLoading: false,
      isError: false,
    });
    render(<RunDetail runRef="LAB-001-R12" onBack={vi.fn()} />);

    expect(mockRun).toHaveBeenCalledWith("LAB-001-R12");
    expect(screen.getByRole("button", { name: "Copy LAB-001-R12" })).toBeInTheDocument();
    expect(screen.getByText(/Played by Asha/)).toHaveTextContent(
      "Voice Maya (deepgram), chosen by staff",
    );
    expect(screen.getByText("Player")).toBeInTheDocument();
    expect(screen.getByText("I'm here.")).toBeInTheDocument();
    expect(
      screen.getByText("1 comment · Select any words to comment on them."),
    ).toBeInTheDocument();
    expect(screen.getByText("Hello", { selector: "mark" })).toBeInTheDocument();
    expect(screen.getByText("Too flat for someone this anxious")).toBeInTheDocument();
    expect(screen.getByText("Felt heard")).toBeInTheDocument();
    expect(screen.getByText(/was cut to fit/)).toBeInTheDocument();
    expect(screen.getByText("Opens up too fast")).toBeInTheDocument();
    expect(screen.getByText("· 2/5", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "How did this run go?" })).toBeInTheDocument();
  });

  it("says when a run has no log yet", () => {
    mockRun.mockReturnValue({
      data: {
        ...summary,
        hasLog: false,
        transcript: [],
        activity: [],
        report: null,
        trimmed: null,
        feedback: [],
        comments: [],
      },
      isLoading: false,
      isError: false,
    });
    render(<RunDetail runRef="LAB-001-R12" onBack={vi.fn()} />);
    expect(screen.getByText(/This run has no log/)).toBeInTheDocument();
    // A run from before voices were recorded says nothing about its voice.
    expect(screen.getByText(/Played by Asha/)).not.toHaveTextContent("Voice");
    expect(screen.getByText("No feedback on this run yet.")).toBeInTheDocument();
  });

  it("says when there is no such run", async () => {
    mockRun.mockReturnValue({ isLoading: false, isError: true, error: { status: 404 } });
    const onBack = vi.fn();
    render(<RunDetail runRef="LAB-009-R1" onBack={onBack} />);
    expect(screen.getByRole("alert")).toHaveTextContent("no run with that reference");
    await userEvent.click(screen.getByRole("button", { name: "All runs" }));
    expect(onBack).toHaveBeenCalled();
  });
});
