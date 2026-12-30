import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { describe, expect, it, vi } from "vitest";

import { CallScreen } from "../components/lab-call/CallScreen";
import { IDLE_CLOCK } from "@ally-ui-mono/shared/lab-call/labCall";

import type { UseLabCallSession } from "@ally-ui-mono/shared/lab-call/useLabCallSession";

const session = (over: Partial<UseLabCallSession> = {}): Omit<UseLabCallSession, "start"> => ({
  phase: "live",
  error: null,
  errorDetail: null,
  sessionId: "ss-1",
  endedByRoleplay: false,
  room: null,
  roleplay: { id: "exam_stress", title: "Priya, the night before a test", portrait: false },
  run: null,
  captions: [],
  activity: [
    { seq: 1, t: 1, agent: "mind", kind: "appraisal", text: "She feels unheard", data: {} },
    { seq: 2, t: 2, agent: "coach", kind: "note", text: "Try a reflection", data: { turn: 1 } },
  ],
  report: null,
  micEnabled: true,
  micTrack: null,
  characterSpeaking: false,
  paused: false,
  coachEnabled: true,
  coach: { enabled: true, maxNotes: 10 },
  voice: null,
  clock: IDLE_CLOCK,
  stop: vi.fn(async () => undefined),
  toggleMic: vi.fn(async () => undefined),
  togglePause: vi.fn(async () => undefined),
  setCoachEnabled: vi.fn(),
  reset: vi.fn(),
  ...over,
});

describe("CallScreen (shared)", () => {
  it("offers no Behind the scenes to a counselor", () => {
    render(<CallScreen lab={session()} />);
    expect(screen.queryByRole("button", { name: /Behind the scenes/ })).not.toBeInTheDocument();
    expect(screen.queryByText("She feels unheard")).not.toBeInTheDocument();
    // The coach is open at the start, with its note.
    expect(screen.getByText("Try a reflection")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Coach/ })).toBeInTheDocument();
  });

  it("offers Behind the scenes where the app asks for it (the admin Lab)", () => {
    render(<CallScreen lab={session()} showBehindTheScenes />);
    expect(screen.getByRole("button", { name: /Behind the scenes/ })).toBeInTheDocument();
  });

  it("shows the server's own words when the start was refused with a reason", () => {
    render(
      <CallScreen
        lab={session({ error: "start", errorDetail: "This roleplay is being updated." })}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("This roleplay is being updated.");
  });

  it("puts the app's badge beside the title", () => {
    render(<CallScreen lab={session()} badge={<span>LAB-001-R12</span>} />);
    expect(screen.getByText("LAB-001-R12")).toBeInTheDocument();
  });
});
