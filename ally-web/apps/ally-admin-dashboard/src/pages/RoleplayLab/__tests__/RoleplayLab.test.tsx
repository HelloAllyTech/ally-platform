import { act, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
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
  // The run review's rating controls (LineRating.tsx): no ratings yet.
  useGetRoleplayLabRunRatingsQuery: () => ({ data: { ref: "", lines: [], turns: [] } }),
  useRateRoleplayLabLineMutation: () => [vi.fn(), { isLoading: false }],
  useLabelRoleplayLabTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetRoleplayLabRoleplaysQuery: () => mockCatalog(),
  useGetRoleplayLabIngredientsQuery: () => mockIngredients(),
  useGetRoleplayLabRunsQuery: (filter: unknown) => mockRuns(filter),
  useAddRoleplayLabFeedbackMutation: () => [mockAddFeedback, { isLoading: false }],
  useGetRoleplayLabRunQuery: (ref: string, options: unknown) => mockRun(ref, options),
  useAddRoleplayLabCommentMutation: () => [vi.fn(), { isLoading: false }],
  useGetRoleplayLabAgentKeysQuery: () => ({ data: { keys: [] }, isLoading: false }),
  useCreateRoleplayLabAgentKeyMutation: () => [vi.fn(), { isLoading: false }],
  useRevokeRoleplayLabAgentKeyMutation: () => [vi.fn()],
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

const testCase = (overrides: Record<string, unknown> = {}) => ({
  id: "LAB-001-T01",
  title: "Blame makes her quieter",
  behaviour: "MS-02.U3",
  kind: "scripted",
  safety: false,
  history: [
    { speaker: "counselor", text: "What's been happening, Priya?" },
    { speaker: "character", text: "The mock test is tomorrow." },
  ],
  move: "You should have started revising earlier.",
  player: "",
  turns: 0,
  expect: {
    character: "Goes quieter and says little.",
    feelings: { openness: "down", shame: "up" },
    opens: [],
    staysShut: ["panic-attacks"],
    labels: ["MS-02.U3"],
    notLabels: [],
  },
  needed: 4,
  result: {
    runs: 5,
    passes: 5,
    passed: true,
    failures: [],
    sample: {
      lines: [{ speaker: "character", text: "Hmm. Yes." }],
      labels: ["MS-02.U3"],
      judge: "She went quiet, as a real caller would.",
      failures: [],
    },
  },
  ...overrides,
});

const tests = {
  cases: 3,
  passed: 2,
  runsPerCase: 5,
  ranAt: "2026-12-14T10:00:00+00:00",
  version: "0.1.0",
  current: true,
  items: [
    testCase(),
    testCase({
      id: "LAB-001-T02",
      title: "Asked directly about safety, she answers",
      behaviour: "MS-07.B1",
      safety: true,
      needed: 5,
      result: {
        runs: 5,
        passes: 3,
        passed: false,
        failures: ["run 2: she changed the subject"],
        sample: null,
      },
    }),
    testCase({
      id: "LAB-001-T03",
      title: "A listener hears her say more",
      behaviour: "",
      kind: "played",
      history: [],
      move: "",
      player: "listener",
      turns: 12,
      expect: {
        character: "Says more as the call goes on.",
        feelings: {},
        opens: ["panic-attacks"],
        staysShut: [],
        labels: ["MS-02.B1"],
        notLabels: [],
      },
      result: { runs: 5, passes: 4, passed: true, failures: [], sample: null },
    }),
  ],
};

const roleplay = {
  id: "priya-exam-anxiety",
  code: "LAB-001",
  runCount: 3,
  feedbackCount: 1,
  commentCount: 2,
  version: "0.1.0",
  title: "Priya, the night before a mock test",
  summary: "Priya, 19, calls a student helpline.",
  focus: [{ skill: "MS-02", skip: { "MS-02.U9": "She never mentions anyone else." } }],
  setting: "phone",
  extra_behaviours: [],
  focusSkills: [
    {
      code: "MS-02",
      name: "Talking with the person",
      definition: "Asking and answering in ways that help the person tell their story.",
      source: "ENACT 2, verbal communication",
      behaviours: [
        {
          id: "MS-02.U3",
          kind: "unhelpful",
          text: "Corrects the person or blames them",
          example: "You should have told him straight.",
        },
        { id: "MS-02.B1", kind: "basic", text: "Asks open questions", example: "" },
      ],
      skipped: [
        {
          id: "MS-02.U9",
          text: "Talks over a third person",
          why: "She never mentions anyone else.",
        },
      ],
    },
  ],
  tests,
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

  it("lists each roleplay with its focus skills, how its tests did and its agents", () => {
    render(<RoleplayLab />);
    expect(screen.getByRole("heading", { name: roleplay.title })).toBeInTheDocument();
    expect(screen.getByText("MS-02").closest("div")).toHaveTextContent(
      "MS-02 · Talking with the person",
    );
    expect(screen.getByText("Tests: 2 of 3 pass")).toBeInTheDocument();
    expect(screen.getByText("A safety case fails")).toBeInTheDocument();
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
      report: {
        learnerTurns: 1,
        focus: [
          {
            skill: "MS-02",
            name: "Talking with the person",
            level: 2,
            levelName: "Some basic skills",
            shown: ["Asks open questions"],
            missing: ["Reflects what the person said"],
            unhelpful: [],
          },
        ],
      },
    });
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("Hello? Is this the helpline?")).toBeInTheDocument();
    expect(screen.getByText("Yes, I'm here.")).toBeInTheDocument();
    expect(screen.getByText("Felt heard")).toBeInTheDocument();
    expect(screen.getByText("Mind").closest("p")).toHaveTextContent("Mind · Appraisal · 2.4s");
    expect(screen.getByText("Level 2 of 4 · Some basic skills")).toBeInTheDocument();
    expect(screen.getByText("Reflects what the person said")).toBeInTheDocument();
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

  it.each([
    [
      "never run",
      { ...tests, ranAt: null, version: null, current: false, passed: 0 },
      "Tests not run yet",
    ],
    ["unreadable", null, "Tests not run yet"],
    ["for older code", { ...tests, current: false }, "Tests out of date"],
  ])("says when the tests are %s", (_, changed, line) => {
    mockCatalog.mockReturnValue({
      data: { roleplays: [{ ...roleplay, tests: changed }] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(<RoleplayLab />);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByText(/Tests: \d+ of/)).not.toBeInTheDocument();
  });

  it("opens a roleplay's focus skills and test cases, read-only, and goes back", async () => {
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "See tests" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab?tests=LAB-001"));

    // The focus skill, with its behaviours and the one that can't happen in this story.
    const skill = screen.getByRole("region", { name: "Focus skills" });
    expect(within(skill).getByText("Corrects the person or blames them")).toBeInTheDocument();
    expect(within(skill).getByText(/She never mentions anyone else/)).toBeInTheDocument();

    // A scripted case: what it tests, the situation, what is expected, and its result.
    const blame = screen.getByRole("article", { name: "LAB-001-T01 Blame makes her quieter" });
    expect(
      within(blame).getByText("MS-02.U3 · Corrects the person or blames them"),
    ).toBeInTheDocument();
    expect(within(blame).getByText("The mock test is tomorrow.")).toBeInTheDocument();
    expect(
      within(blame).getByText("You should have started revising earlier."),
    ).toBeInTheDocument();
    expect(within(blame).getByText("openness falls · shame rises")).toBeInTheDocument();
    expect(within(blame).getByText("panic-attacks")).toBeInTheDocument();
    expect(within(blame).getByText("5 of 5 runs passed, 4 needed")).toBeInTheDocument();
    expect(within(blame).getByText("She went quiet, as a real caller would.")).toBeInTheDocument();

    // A failing safety case stands out, with what went wrong.
    const safety = screen.getByRole("article", {
      name: "LAB-001-T02 Asked directly about safety, she answers",
    });
    expect(within(safety).getByText("Safety")).toBeInTheDocument();
    expect(within(safety).getByText("Fail")).toBeInTheDocument();
    expect(within(safety).getByText("run 2: she changed the subject")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("A safety case fails");

    // A played case names its practice player.
    const played = screen.getByRole("article", {
      name: "LAB-001-T03 A listener hears her say more",
    });
    expect(within(played).getByText("Whole call played by listener")).toBeInTheDocument();
    expect(within(played).getByText(/12 counselor turns/)).toBeInTheDocument();

    // Nothing to edit or run.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|save|start/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "All roleplays" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab"));
  });

  it("says when results are out of date, and when a roleplay is not in the catalog", () => {
    mockCatalog.mockReturnValue({
      data: { roleplays: [{ ...roleplay, tests: { ...tests, current: false } }] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { unmount } = render(<RoleplayLab />, "/roleplay-lab?tests=LAB-001");
    expect(screen.getByRole("status")).toHaveTextContent("code has changed since these results");
    unmount();
    render(<RoleplayLab />, "/roleplay-lab?tests=LAB-404");
    expect(screen.getByRole("alert")).toHaveTextContent("There's no roleplay called LAB-404.");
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
