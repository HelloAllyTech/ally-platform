import { act, render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockCatalog = vi.fn();
const mockLab = vi.fn();
const mockRuns = vi.fn();
const mockRun = vi.fn();
const mockAddFeedback = vi.fn();
const mockIngredients = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabRoleplaysQuery: () => mockCatalog(),
  useGetRoleplayLabIngredientsQuery: () => mockIngredients(),
  useGetRoleplayLabRunsQuery: (filter: unknown) => mockRuns(filter),
  useAddRoleplayLabFeedbackMutation: () => [mockAddFeedback, { isLoading: false }],
  useGetRoleplayLabRunQuery: (ref: string, options: unknown) => mockRun(ref, options),
  useAddRoleplayLabCommentMutation: () => [vi.fn(), { isLoading: false }],
  useGetRoleplayLabAgentKeysQuery: () => ({ data: { keys: [] }, isLoading: false }),
  useCreateRoleplayLabAgentKeyMutation: () => [vi.fn(), { isLoading: false }],
  useRevokeRoleplayLabAgentKeyMutation: () => [vi.fn()],
  useStartRoleplayLabPracticeRunsMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("../useRoleplayLabSession", () => ({
  useRoleplayLabSession: () => mockLab(),
}));
vi.mock("@livekit/components-react", () => ({
  RoomAudioRenderer: () => null,
  RoomContext: { Provider: ({ children }: { children: unknown }) => children },
}));

import { RoleplayLab } from "../RoleplayLab";

let location = "";
const LocationProbe = () => {
  const here = useLocation();
  location = `${here.pathname}${here.search}`;
  return null;
};

const render = (ui: React.ReactElement, at = "/roleplay-lab") =>
  rtlRender(
    <MemoryRouter initialEntries={[at]}>
      {ui}
      <LocationProbe />
    </MemoryRouter>,
  );

const roleplay = {
  id: "priya-exam-anxiety",
  code: "LAB-001",
  runCount: 3,
  feedbackCount: 1,
  commentCount: 2,
  version: "0.1.0",
  title: "Priya, the night before a mock test",
  summary: "Priya, 19, calls a student helpline.",
  trains: ["reflective_listening", "safety_check"],
  languages: ["en"],
  cast: [
    { name: "Actor", role: "Speaks as Priya.", lane: "hot" },
    { name: "Mind", role: "Judges how each turn landed.", lane: "warm" },
  ],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
  ingredients: ["ING-001@1.0.0", "ING-005@1.0.0"],
};

const labState = (overrides: Record<string, unknown> = {}) => ({
  phase: "idle",
  error: null,
  endedByRoleplay: false,
  room: null,
  roleplay: null,
  run: null,
  captions: [],
  activity: [],
  report: null,
  micEnabled: false,
  start: vi.fn(),
  stop: vi.fn(),
  toggleMic: vi.fn(),
  reset: vi.fn(),
  ...overrides,
});

describe("RoleplayLab", () => {
  beforeEach(() => {
    mockCatalog.mockReturnValue({
      data: { roleplays: [roleplay] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    mockLab.mockReturnValue(labState());
    mockRuns.mockReturnValue({ data: { runs: [], nextBefore: null }, isLoading: false });
    mockAddFeedback.mockReset();
    mockRun.mockReset();
    mockRun.mockReturnValue({ data: undefined });
    mockIngredients.mockReturnValue({
      data: {
        groups: [{ key: "character", title: "Character", summary: "Who they talk to." }],
        ingredients: [
          {
            code: "ING-005",
            id: "inner-state",
            name: "Inner state and disclosure gates",
            group: "character",
            status: "ready",
            scope: "recipe",
            version: "1.0.0",
            summary: "The model judges; the code decides.",
            review: null,
            source: ["ally-ai-learn/app/ingredients/inner_state.py"],
            usedBy: [{ code: "LAB-001", title: roleplay.title, pinned: "1.0.0", problem: null }],
            doc: "Feelings are numbers.",
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
  });

  it("lists each roleplay with what it trains and its agents", () => {
    render(<RoleplayLab />);
    expect(screen.getByRole("heading", { name: roleplay.title })).toBeInTheDocument();
    expect(screen.getByText("Reflective listening")).toBeInTheDocument();
    expect(screen.getByText("Safety check")).toBeInTheDocument();
    expect(screen.getByText("Speaks as Priya.", { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/2\.5s, with up to 3 model calls/)).toBeInTheDocument();
  });

  it("starts a session with Play", async () => {
    const lab = labState();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(lab.start).toHaveBeenCalledWith(roleplay);
  });

  it("says when the roleplays could not load, with a retry", async () => {
    const refetch = vi.fn();
    mockCatalog.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    render(<RoleplayLab />);
    expect(screen.getByRole("alert")).toHaveTextContent("didn't load");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("says when there is nothing to play", () => {
    mockCatalog.mockReturnValue({ data: { roleplays: [] }, isLoading: false, isError: false });
    render(<RoleplayLab />);
    expect(screen.getByText(/No roleplays yet/)).toBeInTheDocument();
  });

  it("shows the conversation, each agent's work and the report while live", async () => {
    const lab = labState({
      phase: "live",
      roleplay,
      micEnabled: true,
      captions: [
        { id: "a", speaker: "character", text: "Hello? Is this the helpline?" },
        { id: "u", speaker: "you", text: "Yes, I'm here." },
      ],
      activity: [
        { seq: 1, t: 2.4, agent: "mind", kind: "appraisal", text: "Felt heard", data: {} },
      ],
      report: { learnerTurns: 1, strengths: ["Priya felt heard."], watch: [] },
    });
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("Hello? Is this the helpline?")).toBeInTheDocument();
    expect(screen.getByText("Yes, I'm here.")).toBeInTheDocument();
    expect(screen.getByText("Felt heard")).toBeInTheDocument();
    expect(screen.getByText("Mind").closest("p")).toHaveTextContent("Mind · Appraisal · 2.4s");
    expect(screen.getByText("Priya felt heard.")).toBeInTheDocument();
    expect(screen.getByText("Learner turns")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(lab.toggleMic).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(lab.stop).toHaveBeenCalled();
  });

  it("shows each roleplay's code and how often it was played and reviewed", async () => {
    render(<RoleplayLab />);
    expect(screen.getByRole("button", { name: "Copy LAB-001" })).toHaveTextContent("LAB-001");
    expect(screen.getByText("3 runs · 1 piece of feedback · 2 comments")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "See runs" }));
    // react-router 7 applies navigation in a transition.
    await waitFor(() => expect(location).toBe("/roleplay-lab?view=runs&code=LAB-001"));
    expect(mockRuns).toHaveBeenLastCalledWith({ code: "LAB-001", mine: false, before: undefined });
  });

  it("links each roleplay to the ingredients it is built from", async () => {
    render(<RoleplayLab />);
    expect(screen.getByText("Built from 2 shared ingredients")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "See ingredients" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab?view=ingredients&for=LAB-001"));
    expect(screen.getByText(/Showing the ingredients LAB-001 is built from/)).toBeInTheDocument();
  });

  it("opens an ingredient to read, and goes back to the list", async () => {
    render(<RoleplayLab />, "/roleplay-lab?view=ingredients");
    await userEvent.click(
      screen.getByRole("button", { name: "Read ING-005, Inner state and disclosure gates" }),
    );
    await waitFor(() => expect(location).toBe("/roleplay-lab?view=ingredients&ingredient=ING-005"));
    expect(await screen.findByText("Feelings are numbers.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "All ingredients" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab?view=ingredients"));
  });

  it("switches between roleplays, runs, ingredients and Connect Claude Code", async () => {
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("tab", { name: "Runs and feedback" }));
    expect(await screen.findByText(/No runs yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Ingredients" }));
    expect(await screen.findByText(/shared building blocks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Connect Claude Code" }));
    expect(await screen.findByText(/never who played or wrote them/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Roleplays" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab"));
  });

  it("offers practice players only when the catalog has them", async () => {
    const { unmount } = render(<RoleplayLab />);
    expect(screen.queryByRole("button", { name: "Practice players" })).not.toBeInTheDocument();
    unmount();

    mockCatalog.mockReturnValue({
      data: {
        roleplays: [roleplay],
        practicePlayers: [
          { key: "listener", name: "The listener", style: "Asks open questions." },
          { key: "fixer", name: "The fixer", style: "Jumps to solutions." },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Practice players" }));
    expect(screen.getByRole("dialog", { name: "Run practice players" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "The listener" })).toBeChecked();
  });

  it("keeps the Played by filter in the URL and passes it to the runs", async () => {
    render(<RoleplayLab />, "/roleplay-lab?view=runs&code=LAB-001&players=practice");
    expect(mockRuns).toHaveBeenLastCalledWith({
      code: "LAB-001",
      mine: false,
      before: undefined,
      players: "practice",
    });

    await userEvent.click(screen.getByRole("button", { name: "People" }));
    await waitFor(() =>
      expect(location).toBe("/roleplay-lab?view=runs&code=LAB-001&players=people"),
    );
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab?view=runs&code=LAB-001"));
    expect(mockRuns).toHaveBeenLastCalledWith({
      code: "LAB-001",
      mine: false,
      before: undefined,
      players: undefined,
    });
  });

  it("shows the run's reference while playing", () => {
    mockLab.mockReturnValue(
      labState({ phase: "live", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
    );
    render(<RoleplayLab />);
    expect(screen.getByRole("button", { name: "Copy LAB-001-R12" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "How did this run go?" })).not.toBeInTheDocument();
  });

  it("asks for feedback on the run once it has ended", async () => {
    mockAddFeedback.mockReturnValue({ unwrap: () => Promise.resolve({ id: "f1" }) });
    mockLab.mockReturnValue(
      labState({ phase: "ended", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
    );
    render(<RoleplayLab />);

    await userEvent.click(screen.getByRole("radio", { name: "4 out of 5" }));
    await userEvent.type(screen.getByLabelText("What should change"), "Slower to trust");
    await userEvent.click(screen.getByRole("button", { name: "Save feedback" }));

    expect(mockAddFeedback).toHaveBeenCalledWith({
      ref: "LAB-001-R12",
      rating: 4,
      whatToChange: "Slower to trust",
    });
    expect(await screen.findByText("Saved. Claude Code can find it as LAB-001-R12.")).toBeVisible();
  });

  it("waits for the saved conversation, then opens it for comments", async () => {
    const ended = labState({
      phase: "ended",
      roleplay,
      run: { id: "r1", ref: "LAB-001-R12" },
      captions: [{ id: "1", speaker: "you", text: "Live caption" }],
    });
    mockLab.mockReturnValue(ended);
    mockRun.mockReturnValue({ data: undefined });
    const { rerender } = render(<RoleplayLab />);

    expect(screen.getByText("Saving the conversation, so you can comment on it…")).toBeVisible();
    expect(screen.getByText("Live caption")).toBeInTheDocument();
    expect(mockRun).toHaveBeenLastCalledWith("LAB-001-R12", { pollingInterval: 2000 });

    mockRun.mockReturnValue({
      data: {
        id: "r1",
        ref: "LAB-001-R12",
        hasLog: true,
        transcript: [{ seq: 1, t: 1, speaker: "player", text: "Saved line", interrupted: false }],
        activity: [],
        report: null,
        trimmed: null,
        feedback: [],
        comments: [],
      },
    });
    rerender(
      <MemoryRouter>
        <RoleplayLab />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Select any words to comment on them.")).toBeVisible();
    expect(screen.getByText("Saved line")).toBeInTheDocument();
    expect(screen.queryByText("Live caption")).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "How did this run go?" })).toBeInTheDocument();
    await waitFor(() =>
      expect(mockRun).toHaveBeenLastCalledWith("LAB-001-R12", { pollingInterval: 0 }),
    );
  });

  it("stops waiting for the conversation after a minute and says so", () => {
    vi.useFakeTimers();
    try {
      mockLab.mockReturnValue(
        labState({ phase: "ended", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
      );
      mockRun.mockReturnValue({ data: undefined });
      render(<RoleplayLab />);
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText(/wasn't saved, so you can't comment on its words/)).toBeVisible();
      expect(mockRun).toHaveBeenLastCalledWith("LAB-001-R12", { pollingInterval: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("says why there is no feedback form for an unrecorded session", () => {
    mockLab.mockReturnValue(labState({ phase: "ended", roleplay }));
    render(<RoleplayLab />);
    expect(screen.getByText(/wasn't recorded/)).toBeInTheDocument();
  });

  it("offers to play again or go back once it has ended", async () => {
    const lab = labState({ phase: "ended", roleplay, endedByRoleplay: true });
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    expect(screen.getByText("The roleplay ended the session.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Play again" }));
    expect(lab.start).toHaveBeenCalledWith(roleplay);
    await userEvent.click(screen.getByRole("button", { name: "All roleplays" }));
    expect(lab.reset).toHaveBeenCalled();
  });

  it("shows why a session could not start", () => {
    mockLab.mockReturnValue(labState({ error: "microphone", phase: "ended", roleplay }));
    render(<RoleplayLab />);
    expect(screen.getByRole("alert")).toHaveTextContent("Allow microphone access");
  });
});
