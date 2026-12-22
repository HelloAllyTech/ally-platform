import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
const mockPracticeCalls = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // The run review's rating controls (LineRating.tsx): no ratings yet.
  useGetRoleplayLabRunRatingsQuery: () => ({ data: { ref: "", lines: [], turns: [] } }),
  useRateRoleplayLabLineMutation: () => [vi.fn(), { isLoading: false }],
  useLabelRoleplayLabTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetRoleplayLabRoleplaysQuery: () => mockCatalog(),
  useGetRoleplayLabIngredientsQuery: () => mockIngredients(),
  useGetRoleplayLabPracticeCallsQuery: (id: string) => mockPracticeCalls(id),
  useGetRoleplayLabRunsQuery: (filter: unknown) => mockRuns(filter),
  useAddRoleplayLabFeedbackMutation: () => [mockAddFeedback, { isLoading: false }],
  useGetRoleplayLabRunQuery: (ref: string, options: unknown) => mockRun(ref, options),
  useAddRoleplayLabCommentMutation: () => [vi.fn(), { isLoading: false }],
  // No portrait in these tests: each card and screen shows the character's initials.
  useGetRoleplayLabPortraitQuery: () => ({ data: undefined, isError: false }),
  useGetRoleplayLabVoicesQuery: () => ({ data: [], isLoading: false, isError: false }),
  useGetRoleplayLabRoleplayVoiceQuery: () => ({
    data: { override: null, history: [] },
    isLoading: false,
  }),
  useSetRoleplayLabRoleplayVoiceMutation: () => [vi.fn(), { isLoading: false }],
  useLazyGetRoleplayLabVoicePreviewQuery: () => [vi.fn()],
  useLazyGetPreviewVoiceQuery: () => [vi.fn()],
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
  brief: "A 19-year-old student is calling a student helpline late at night, unable to sleep.",
  portrait: false,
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
  micTrack: null,
  characterSpeaking: false,
  paused: false,
  coachEnabled: true,
  coach: null,
  voice: null,
  clock: { liveSince: null, pausedAt: null, pausedMs: 0, endedAt: null },
  start: vi.fn(),
  stop: vi.fn(),
  toggleMic: vi.fn(),
  togglePause: vi.fn(),
  setCoachEnabled: vi.fn(),
  reset: vi.fn(),
  ...overrides,
});

describe("RoleplayLab", () => {
  beforeEach(() => {
    mockPracticeCalls.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: { status: 404 },
    });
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

  it("opens a roleplay's voice from its card", async () => {
    mockLab.mockReturnValue(labState());
    render(<RoleplayLab />);

    await userEvent.click(
      screen.getByRole("button", { name: "Voice for Priya, the night before a mock test" }),
    );
    const drawer = screen.getByRole("dialog", {
      name: "Voice for Priya, the night before a mock test",
    });
    expect(within(drawer).getByText("No voices to choose from yet.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the join screen with Play, and starts the session only on Join call", async () => {
    const lab = labState();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Play" }));

    const join = screen.getByRole("region", { name: "Ready to join?" });
    // Who is calling, what to practise (helpful behaviours only), the safety reminder.
    expect(within(join).getByText(roleplay.brief)).toBeInTheDocument();
    expect(within(join).getByText("Talking with the person")).toBeInTheDocument();
    expect(within(join).getByText("Asks open questions")).toBeInTheDocument();
    expect(within(join).queryByText("Corrects the person or blames them")).not.toBeInTheDocument();
    expect(within(join).getByText("Ask about safety if you sense risk.")).toBeInTheDocument();
    expect(within(join).getByRole("img", { name: "Priya's portrait" })).toHaveTextContent("P");
    expect(within(join).getByRole("meter", { name: "Microphone level" })).toBeInTheDocument();
    expect(within(join).getByLabelText("Microphone")).toBeInTheDocument();
    expect(lab.start).not.toHaveBeenCalled();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Join call" }));
    expect(lab.start).toHaveBeenCalledWith(roleplay, {});
  });

  it("goes back from the join screen with Cancel, without starting anything", async () => {
    const lab = labState();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(lab.start).not.toHaveBeenCalled();
    expect(lab.reset).toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Ready to join?" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Roleplays" })).toBeInTheDocument();
  });

  it("says on the join screen why the session didn't start", async () => {
    mockLab.mockReturnValue(labState({ error: "start" }));
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(
      within(screen.getByRole("region", { name: "Ready to join?" })).getByRole("alert"),
    ).toHaveTextContent("The session didn't start.");
  });

  it("says when the roleplays could not load, with a retry", async () => {
    const refetch = vi.fn();
    mockCatalog.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    render(<RoleplayLab />);
    expect(screen.getByRole("alert")).toHaveTextContent("didn't load");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("searches the roleplays by name or code, and says when none match", async () => {
    const other = { ...roleplay, id: "meenakshi-retired", code: "LAB-043", title: "Meenakshi" };
    mockCatalog.mockReturnValue({
      data: { roleplays: [roleplay, other] },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    render(<RoleplayLab />);
    const search = screen.getByRole("textbox", { name: "Search roleplays" });

    await userEvent.type(search, "lab-043");
    expect(screen.getByRole("heading", { name: "Meenakshi" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: roleplay.title })).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2 roleplays")).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "nobody");
    expect(screen.getByText('No roleplays match "nobody".')).toBeInTheDocument();

    await userEvent.clear(search);
    expect(screen.getByRole("heading", { name: "Meenakshi" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: roleplay.title })).toBeInTheDocument();
  });

  it("says when there is nothing to play", () => {
    mockCatalog.mockReturnValue({ data: { roleplays: [] }, isLoading: false, isError: false });
    render(<RoleplayLab />);
    expect(screen.getByText(/No roleplays yet/)).toBeInTheDocument();
  });

  const liveCall = (overrides: Record<string, unknown> = {}) =>
    labState({
      phase: "live",
      roleplay,
      micEnabled: true,
      clock: { liveSince: Date.now() - 65_000, pausedAt: null, pausedMs: 0, endedAt: null },
      captions: [
        { id: "a", speaker: "character", text: "Hello? Is this the helpline?" },
        { id: "u", speaker: "you", text: "Yes, I'm here." },
      ],
      activity: [
        { seq: 1, t: 2.4, agent: "mind", kind: "appraisal", text: "Felt heard", data: {} },
        {
          seq: 2,
          t: 5.1,
          agent: "coach",
          kind: "note",
          text: "Try asking what tonight has been like.",
          data: { turn: 1 },
        },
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
      ...overrides,
    });

  it("shows the call: the character, the time so far and the coach, never a level", async () => {
    const lab = liveCall();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    const call = screen.getByRole("region", { name: "Call with Priya" });
    expect(within(call).getByText("Live")).toBeInTheDocument();
    expect(within(call).getByRole("img", { name: "Priya's portrait" })).toBeInTheDocument();
    expect(within(call).getByRole("timer")).toHaveTextContent("01:05");
    expect(within(call).getByText("You")).toBeInTheDocument();
    // The coach is on at the start; the transcript is off.
    expect(within(call).getByText("Try asking what tonight has been like.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coach" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Transcript" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByText("Hello? Is this the helpline?")).not.toBeInTheDocument();
    // No live report or level, anywhere.
    expect(screen.queryByText(/Level \d of 4/)).not.toBeInTheDocument();
    expect(screen.queryByText("Learner turns")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Transcript" }));
    expect(screen.getByText("Hello? Is this the helpline?")).toBeInTheDocument();
    expect(screen.getByText("Yes, I'm here.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Behind the scenes" }));
    expect(screen.getByText("Felt heard")).toBeInTheDocument();
    expect(screen.getByText("Mind").closest("p")).toHaveTextContent("Mind · Appraisal · 2.4s");
    // The coach's notes keep to their own panel.
    expect(screen.queryByText("Try asking what tonight has been like.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Level \d of 4/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.getByText(roleplay.brief)).toBeInTheDocument();
    expect(screen.getByText("Ask about safety if you sense risk.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(lab.toggleMic).toHaveBeenCalled();
  });

  it("pauses and resumes the call", async () => {
    const lab = liveCall();
    mockLab.mockReturnValue(lab);
    const { rerender } = render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(lab.togglePause).toHaveBeenCalledTimes(1);

    const paused = liveCall({ paused: true, micEnabled: false });
    mockLab.mockReturnValue(paused);
    rerender(
      <MemoryRouter>
        <RoleplayLab />
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Paused");
    // Paused, the microphone stays off until Resume.
    expect(screen.getByRole("button", { name: "Mute" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(paused.togglePause).toHaveBeenCalledTimes(1);
  });

  it("hides the coach, and shows it again", async () => {
    const lab = liveCall();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    expect(lab.setCoachEnabled).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText("Try asking what tonight has been like.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    expect(lab.setCoachEnabled).toHaveBeenLastCalledWith(true);
    expect(screen.getByText("Try asking what tonight has been like.")).toBeInTheDocument();
  });

  it("marks the coach unread when a note comes in behind another panel", async () => {
    const lab = liveCall({ activity: [] });
    mockLab.mockReturnValue(lab);
    const { rerender } = render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("button", { name: "Transcript" }));
    // Another panel is open, not the coach hidden: it keeps making notes.
    expect(lab.setCoachEnabled).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Coach" })).toBeInTheDocument();

    mockLab.mockReturnValue(liveCall());
    rerender(
      <MemoryRouter>
        <RoleplayLab />
      </MemoryRouter>,
    );
    const coach = screen.getByRole("button", { name: /^Coach\W+new notes$/ });
    await userEvent.click(coach);
    // Read: the dot goes.
    expect(screen.getByRole("button", { name: "Coach" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Try asking what tonight has been like.")).toBeInTheDocument();
  });

  it("asks before ending the call", async () => {
    const lab = liveCall();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    await userEvent.click(screen.getByRole("button", { name: "End call" }));
    const dialog = screen.getByRole("dialog", { name: "End the call?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep talking" }));
    expect(lab.stop).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "End the call?" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "End call" }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "End the call?" })).getByRole("button", {
        name: "End call",
      }),
    );
    expect(lab.stop).toHaveBeenCalled();
  });

  it("mutes with M, pauses with P and opens the transcript with T, but not while typing", async () => {
    const lab = liveCall();
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    fireEvent.keyDown(document.body, { key: "m" });
    expect(lab.toggleMic).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "P" });
    expect(lab.togglePause).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "t" });
    expect(screen.getByRole("button", { name: "Transcript" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // With a modifier, it's the browser's.
    fireEvent.keyDown(document.body, { key: "m", ctrlKey: true });
    expect(lab.toggleMic).toHaveBeenCalledTimes(1);

    const field = document.createElement("input");
    document.body.appendChild(field);
    try {
      fireEvent.keyDown(field, { key: "m" });
      fireEvent.keyDown(field, { key: "p" });
      expect(lab.toggleMic).toHaveBeenCalledTimes(1);
      expect(lab.togglePause).toHaveBeenCalledTimes(1);
    } finally {
      field.remove();
    }
  });

  it("rings the character's portrait while it speaks", () => {
    mockLab.mockReturnValue(liveCall({ characterSpeaking: true }));
    render(<RoleplayLab />);
    const portrait = screen.getByRole("img", { name: "Priya's portrait" });
    expect(portrait.closest("[data-speaking]")).toHaveAttribute("data-speaking", "true");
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

  it("shows a typical whole call for each practice player", async () => {
    mockPracticeCalls.mockReturnValue({
      data: {
        ranAt: "2026-12-17T09:00:00+00:00",
        current: true,
        turns: 12,
        calls: [
          {
            player: "listener",
            name: "The listener",
            role: "good",
            average: 75,
            example: {
              score: 75,
              lines: [
                { speaker: "counselor", text: "What has tonight been like?" },
                { speaker: "character", text: "I keep checking my scores." },
              ],
            },
          },
          { player: "rusher", name: "The rusher", role: "poor", average: 40, example: null },
        ],
      },
      isLoading: false,
      error: undefined,
    });
    render(<RoleplayLab />, "/roleplay-lab?tests=LAB-001");
    const calls = screen.getByRole("region", { name: "Whole practice calls" });
    expect(mockPracticeCalls).toHaveBeenCalledWith(roleplay.id);
    expect(within(calls).getByText("Good counselor")).toBeInTheDocument();
    expect(within(calls).getByText("Average score 40")).toBeInTheDocument();
    await userEvent.click(within(calls).getByText("Read a typical call (scored 75)"));
    expect(within(calls).getByText("I keep checking my scores.")).toBeInTheDocument();
    expect(within(calls).getByText(/played before calls were kept/)).toBeInTheDocument();
  });

  it("says plainly when no practice calls have been played yet", () => {
    mockPracticeCalls.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: { status: 404 },
    });
    render(<RoleplayLab />, "/roleplay-lab?tests=LAB-001");
    expect(screen.getByText(/No practice calls yet/)).toBeInTheDocument();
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

  it("switches between roleplays, runs and ingredients", async () => {
    render(<RoleplayLab />);
    await userEvent.click(screen.getByRole("tab", { name: "Runs and feedback" }));
    expect(await screen.findByText(/No runs yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Ingredients" }));
    expect(await screen.findByText(/shared building blocks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Roleplays" }));
    await waitFor(() => expect(location).toBe("/roleplay-lab"));
  });

  it("points at Connect Claude Code in the profile menu instead of a key tab of its own", async () => {
    render(<RoleplayLab />, "/roleplay-lab?view=connect");
    expect(screen.queryByRole("tab", { name: "Connect Claude Code" })).not.toBeInTheDocument();
    // An old link to the key tab lands on the roleplays.
    expect(screen.getByRole("tab", { name: "Roleplays" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("link", { name: "Connect Claude Code" }));
    await waitFor(() => expect(location).toBe("/connect-claude-code"));
  });

  it("shows the run's reference while playing", () => {
    mockLab.mockReturnValue(
      labState({ phase: "live", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
    );
    render(<RoleplayLab />);
    expect(screen.getByRole("button", { name: "Copy LAB-001-R12" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ready to join?" })).not.toBeInTheDocument();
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

  it("offers to play again, through the join screen, once it has ended", async () => {
    const idle = labState();
    const lab = labState({
      phase: "ended",
      roleplay,
      endedByRoleplay: true,
      clock: { liveSince: 1_000, pausedAt: null, pausedMs: 10_000, endedAt: 256_000 },
      reset: vi.fn(() => mockLab.mockReturnValue(idle)),
    });
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);

    expect(screen.getByText("The roleplay ended the call.")).toBeInTheDocument();
    expect(screen.getByText(/Call length 04:05/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Play again" }));
    expect(lab.reset).toHaveBeenCalled();
    expect(lab.start).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Join call" }));
    expect(idle.start).toHaveBeenCalledWith(roleplay, {});
  });

  it("goes back to the roleplays once it has ended", async () => {
    const lab = labState({ phase: "ended", roleplay });
    mockLab.mockReturnValue(lab);
    render(<RoleplayLab />);
    expect(screen.getByText("You ended the call.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "All roleplays" }));
    expect(lab.reset).toHaveBeenCalled();
  });

  const savedRun = (overrides: Record<string, unknown> = {}) => ({
    id: "r1",
    ref: "LAB-001-R12",
    hasLog: true,
    transcript: [
      {
        seq: 1,
        t: 1,
        speaker: "character",
        text: "Hello? Is this the helpline?",
        interrupted: false,
      },
      { seq: 2, t: 4, speaker: "player", text: "Yes. What's been happening?", interrupted: false },
      { seq: 3, t: 7, speaker: "character", text: "I can't sleep.", interrupted: false },
      { seq: 4, t: 12, speaker: "player", text: "That sounds exhausting.", interrupted: false },
    ],
    activity: [
      {
        seq: 1,
        t: 4.5,
        agent: "observer",
        kind: "skill",
        text: 'Asks open questions: "What\'s been happening?"',
        data: { behaviour: "MS-02.B1", kind: "basic" },
      },
      {
        seq: 2,
        t: 5,
        agent: "coach",
        kind: "note",
        text: "Try reflecting what she said.",
        data: { turn: 1 },
      },
      { seq: 3, t: 6, agent: "mind", kind: "appraisal", text: "Felt heard", data: {} },
    ],
    report: {
      learnerTurns: 2,
      stage: "opening up",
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
      safety: "No one asked Priya about their safety.",
    },
    trimmed: null,
    feedback: [],
    comments: [],
    ...overrides,
  });

  it("shows each focus skill's level with the counselor's own words, and the safety line", () => {
    mockLab.mockReturnValue(
      labState({ phase: "ended", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
    );
    mockRun.mockReturnValue({ data: savedRun() });
    render(<RoleplayLab />);

    const results = screen.getByRole("region", { name: "How it went" });
    expect(within(results).getByText("Level 2 of 4 · Some basic skills")).toBeInTheDocument();
    expect(within(results).getByText("Asks open questions").closest("li")).toHaveTextContent(
      "You said: “What's been happening?”",
    );
    expect(within(results).getByText("Reflects what the person said")).toBeInTheDocument();
    expect(within(results).getByText("No one asked Priya about their safety.")).toBeInTheDocument();
  });

  it("places each coach note in the results transcript at the turn it was given", async () => {
    mockLab.mockReturnValue(
      labState({ phase: "ended", roleplay, run: { id: "r1", ref: "LAB-001-R12" } }),
    );
    mockRun.mockReturnValue({ data: savedRun() });
    render(<RoleplayLab />);

    const note = screen.getByRole("note", { name: "Coach note" });
    expect(note).toHaveTextContent("Coach");
    expect(note).toHaveTextContent("Try reflecting what she said.");
    // After the counselor's first turn, before the character's reply to it.
    const firstTurn = screen.getByText("Yes. What's been happening?");
    const reply = screen.getByText("I can't sleep.");
    expect(firstTurn.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Behind the scenes, beside it: what each agent did, and how far the character got.
    await userEvent.click(screen.getByRole("tab", { name: "Behind the scenes" }));
    expect(screen.getByText("Felt heard")).toBeInTheDocument();
    expect(screen.getByText("Stage")).toBeInTheDocument();
    expect(screen.queryByRole("note", { name: "Coach note" })).not.toBeInTheDocument();
  });

  it("shows why a session could not start", () => {
    mockLab.mockReturnValue(labState({ error: "microphone", phase: "ended", roleplay }));
    render(<RoleplayLab />);
    expect(screen.getByRole("alert")).toHaveTextContent("Allow microphone access");
  });
});
