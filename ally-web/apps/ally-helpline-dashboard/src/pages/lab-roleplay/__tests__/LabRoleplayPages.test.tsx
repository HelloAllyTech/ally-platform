import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { brief, result, joinProps, continueTrack } = vi.hoisted(() => ({
  continueTrack: vi.fn(),
  brief: { current: undefined as unknown },
  result: { current: undefined as unknown },
  joinProps: { current: null as Record<string, unknown> | null },
}));

vi.mock("@api", () => ({
  useGetLabRoleplayBriefQuery: () => ({ data: brief.current, isLoading: false, isError: false }),
  useGetLabRoleplayPortraitQuery: () => ({ data: undefined }),
  useStartLabRoleplaySessionMutation: () => [vi.fn()],
  useGetLabRoleplayResultQuery: () => ({
    data: result.current,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetLearnerDebriefQuery: () => ({ isLoading: false }),
}));

// The debrief engine's own component; its states are covered by its own tests.
vi.mock("@components/debrief-tab", () => ({
  DebriefTab: ({ sessionId }: { sessionId: string }) => (
    <div data-testid="debrief-tab">{sessionId}</div>
  ),
}));

vi.mock("@hooks", () => ({
  useUser: () => ({ user: { name: "Asha Rao" } }),
  useContinueTrack: () => continueTrack,
}));

vi.mock("@constants", () => ({
  LIVEKIT_CONFIG: {},
  ROUTES: { LEARN: "/learn" },
}));

vi.mock("@ally-ui-mono/ui-shared/lib/roleplay-lab-call", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  JoinScreen: (props: Record<string, unknown>) => {
    joinProps.current = props;
    return <div data-testid="join-screen" />;
  },
  CallScreen: () => <div data-testid="call-screen" />,
}));

import { LabRoleplayCall } from "../LabRoleplayCall";
import { LabRoleplayResults } from "../LabRoleplayResults";

const aBrief = (over: Record<string, unknown> = {}) => ({
  scenarioId: 42,
  code: "LAB-001",
  title: "Priya, the night before a test",
  summary: "A student who can't sleep.",
  setting: "phone",
  focusSkills: [],
  playState: "available",
  portrait: false,
  coach: { onAtStart: true },
  ...over,
});

const at = (path: string, route: string, element: React.ReactElement) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  );

describe("LabRoleplayCall", () => {
  beforeEach(() => {
    joinProps.current = null;
  });

  it("opens on the shared join screen, labelled a Lab roleplay", () => {
    brief.current = aBrief();
    at("/lab-roleplay/42", "/lab-roleplay/:scenarioId", <LabRoleplayCall />);
    expect(screen.getByTestId("join-screen")).toBeTruthy();
    expect(joinProps.current?.roleplay).toMatchObject({
      id: "42",
      title: "Priya, the night before a test",
    });
  });

  it("says a roleplay being updated can't be started, with no join", () => {
    brief.current = aBrief({ playState: "updating" });
    at("/lab-roleplay/42", "/lab-roleplay/:scenarioId", <LabRoleplayCall />);
    expect(screen.queryByTestId("join-screen")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("being updated");
  });
});

describe("LabRoleplayResults", () => {
  it("shows the score, why it was capped, the safety line and coach notes", () => {
    result.current = {
      scenarioSessionId: "ss-1",
      scenarioId: 42,
      title: "Priya",
      status: "ready",
      score: 49,
      capped: true,
      cap: 49,
      capReason: "You didn't ask about safety in this call, so the score is capped at 49.",
      safety: { asked: false, line: "No one asked Priya about their safety." },
      skills: [
        {
          skill: "MS-02",
          name: "Reflecting feelings",
          level: 4,
          levelName: "Basic and advanced skills",
          shown: ["Reflected a feeling"],
          missing: [],
          unhelpful: [],
        },
      ],
      transcript: [
        { seq: 1, t: 1, speaker: "you", text: "Hi Priya" },
        { seq: 2, t: 4, speaker: "character", text: "Hey" },
      ],
      coachNotes: [{ t: 2, turn: 1, text: "Try a reflection" }],
      durationS: 300,
    };
    at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
    expect(screen.getByText("49")).toBeTruthy();
    expect(screen.getByText(/capped at 49/)).toBeTruthy();
    expect(screen.getByText("No one asked Priya about their safety.")).toBeTruthy();
    expect(screen.getByText("Reflecting feelings")).toBeTruthy();
    expect(screen.getByText("Try a reflection")).toBeTruthy();
    expect(screen.getByText("Hi Priya")).toBeTruthy();
  });

  const ready = (over: Record<string, unknown> = {}) => ({
    scenarioSessionId: "ss-1",
    scenarioId: 42,
    title: "Priya",
    status: "ready",
    score: 75,
    capped: false,
    cap: 49,
    capReason: null,
    safety: { asked: true, line: "You asked Priya directly about their safety." },
    skills: [
      {
        skill: "MS-02",
        name: "Reflecting feelings",
        level: 3,
        levelName: "All basic skills",
        shown: [],
        missing: [],
        unhelpful: [],
      },
    ],
    transcript: [{ seq: 1, t: 1, speaker: "you", text: "Hi Priya" }],
    coachNotes: [],
    durationS: 120,
    ...over,
  });

  it("shows the debrief for this session after the score and the levels", () => {
    result.current = ready({ debrief: true });
    at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
    const debrief = screen.getByTestId("lab-roleplay-debrief");
    expect(screen.getByTestId("debrief-tab").textContent).toBe("ss-1");
    const levels = screen.getByText("Reflecting feelings");
    // DOCUMENT_POSITION_FOLLOWING: the debrief comes after the skills report.
    expect(levels.compareDocumentPosition(debrief) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no debrief section when the roleplay's debrief is off", () => {
    result.current = ready({ debrief: false });
    at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
    expect(screen.queryByTestId("lab-roleplay-debrief")).toBeNull();
    expect(screen.getByText("Reflecting feelings")).toBeTruthy();
  });

  it("waits while the call's report is on its way", () => {
    result.current = { status: "pending" };
    at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
    expect(screen.getByRole("status").textContent).toContain("Working out");
  });

  describe("in a course", () => {
    beforeEach(() => {
      continueTrack.mockClear();
      sessionStorage.setItem(
        "activeTrackContext",
        JSON.stringify({ trackId: "tr-1", itemId: "it-1" }),
      );
    });
    afterEach(() => sessionStorage.clear());

    it("leads on with Continue, and Play again replays as the same course item", () => {
      result.current = ready({ trackItemProgressId: "tip-1" });
      at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
      fireEvent.click(screen.getAllByText("Continue")[0]);
      expect(continueTrack).toHaveBeenCalled();
      expect(screen.getByText("Play again")).toBeTruthy();
    });

    it("shows only that the assessment was submitted when the course hides results", () => {
      result.current = ready({
        trackItemProgressId: "tip-1",
        resultsHidden: true,
        score: null,
        skills: [],
        coachNotes: [],
      });
      at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
      expect(screen.getByTestId("lab-results-submitted")).toBeTruthy();
      expect(screen.queryByText("75")).toBeNull();
      expect(screen.queryByText("Reflecting feelings")).toBeNull();
    });
  });

  it("says there are no results when nobody joined", () => {
    result.current = { status: "abandoned", scenarioId: 42 };
    at("/lab-roleplay-results/ss-1", "/lab-roleplay-results/:sessionId", <LabRoleplayResults />);
    expect(screen.getByText(/ended before it started/)).toBeTruthy();
  });
});
