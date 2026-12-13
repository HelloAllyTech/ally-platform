import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockCatalog = vi.fn();
const mockLab = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabRoleplaysQuery: () => mockCatalog(),
}));
vi.mock("../useRoleplayLabSession", () => ({
  useRoleplayLabSession: () => mockLab(),
}));
vi.mock("@livekit/components-react", () => ({
  RoomAudioRenderer: () => null,
  RoomContext: { Provider: ({ children }: { children: unknown }) => children },
}));

import { RoleplayLab } from "../RoleplayLab";

const roleplay = {
  id: "priya-exam-anxiety",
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
};

const labState = (overrides: Record<string, unknown> = {}) => ({
  phase: "idle",
  error: null,
  endedByRoleplay: false,
  room: null,
  roleplay: null,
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
