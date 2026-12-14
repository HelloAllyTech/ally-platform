import { act, renderHook } from "@testing-library/react";
import { RoomEvent, type Room } from "livekit-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockStart = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useStartRoleplayLabSessionMutation: () => [mockStart],
}));

import { AGENT_JOIN_TIMEOUT_MS, useRoleplayLabSession } from "../useRoleplayLabSession";

type Handler = (...args: unknown[]) => void;

class FakeRoom {
  handlers = new Map<string, Handler[]>();
  textHandlers = new Map<string, Handler>();
  remoteParticipants = new Map<string, unknown>();
  localParticipant = {
    identity: "lab-42",
    isMicrophoneEnabled: false,
    setMicrophoneEnabled: vi.fn(async (on: boolean) => {
      this.localParticipant.isMicrophoneEnabled = on;
    }),
  };
  connect = vi.fn(async (_url: string, _token: string) => undefined);
  startAudio = vi.fn(async () => undefined);
  disconnect = vi.fn(async () => {
    this.emit(RoomEvent.Disconnected);
  });

  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  registerTextStreamHandler(topic: string, handler: Handler) {
    this.textHandlers.set(topic, handler);
  }

  emit(event: string, ...args: unknown[]) {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }

  agentJoins() {
    this.remoteParticipants.set("agent", {});
    this.emit(RoomEvent.ParticipantConnected, {});
  }

  agentLeaves() {
    this.remoteParticipants.clear();
    this.emit(RoomEvent.ParticipantDisconnected, {});
  }

  send(packet: unknown) {
    const payload = new TextEncoder().encode(JSON.stringify(packet));
    this.emit(RoomEvent.DataReceived, payload, undefined, undefined, "roleplay-lab");
  }

  async caption(identity: string, segment: string, pieces: string[]) {
    const reader = {
      info: { id: `stream-${segment}`, attributes: { "lk.segment_id": segment } },
      readAll: async () => pieces.join(""),
      async *[Symbol.asyncIterator]() {
        for (const piece of pieces) yield piece;
      },
    };
    this.textHandlers.get("lk.transcription")?.(reader, { identity });
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

const roleplay = {
  id: "priya-exam-anxiety",
  version: "0.1.0",
  title: "Priya, the night before a mock test",
  summary: "Priya calls.",
  focus: [{ skill: "MS-02", skip: {} }],
  languages: ["en"],
  cast: [{ name: "Actor", role: "Speaks.", lane: "hot" as const }],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
};

const session = {
  token: "jwt",
  roomName: "lab-priya-exam-anxiety-1a2b3c4d",
  serverUrl: "wss://livekit.test",
  language: "en",
  roleplay,
  runId: "0b8c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d",
  runRef: "LAB-001-R12",
};

const setup = () => {
  const room = new FakeRoom();
  const hook = renderHook(() =>
    useRoleplayLabSession({ createRoom: () => room as unknown as Room }),
  );
  return { room, hook };
};

describe("useRoleplayLabSession", () => {
  beforeEach(() => {
    mockStart.mockReset();
    mockStart.mockReturnValue({ unwrap: () => Promise.resolve(session) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens the room, joins with the microphone on and waits for the roleplay", async () => {
    const { room, hook } = setup();

    await act(() => hook.result.current.start(roleplay));

    expect(mockStart).toHaveBeenCalledWith({
      roleplayId: "priya-exam-anxiety",
      language: undefined,
    });
    expect(room.connect).toHaveBeenCalledWith("wss://livekit.test", "jwt");
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(hook.result.current.phase).toBe("waiting");
    expect(hook.result.current.micEnabled).toBe(true);
    expect(hook.result.current.run).toEqual({ id: session.runId, ref: "LAB-001-R12" });

    act(() => room.agentJoins());
    expect(hook.result.current.phase).toBe("live");
  });

  it("folds the worker's messages and both sides' captions into state", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));
    act(() => room.agentJoins());

    act(() => {
      room.send({
        type: "activity",
        seq: 1,
        t: 0.5,
        agent: "mind",
        kind: "state",
        text: "Guarded",
      });
      room.send({ type: "report", data: { learnerTurns: 0 } });
      // Another topic, or a malformed packet, changes nothing.
      room.emit(
        RoomEvent.DataReceived,
        new TextEncoder().encode("{}"),
        undefined,
        undefined,
        "other",
      );
      room.emit(
        RoomEvent.DataReceived,
        new TextEncoder().encode("nope"),
        undefined,
        undefined,
        "roleplay-lab",
      );
    });
    await act(() => room.caption("agent-1", "SG_a", ["Hello", "? Sorry."]));
    await act(() => room.caption("lab-42", "SG_u", ["hi priya"]));
    await act(() => room.caption("lab-42", "SG_u", ["Hi Priya."]));

    const state = hook.result.current;
    expect(state.activity.map(e => e.text)).toEqual(["Guarded"]);
    expect(state.report).toEqual({ learnerTurns: 0 });
    expect(state.captions).toEqual([
      { id: "SG_a", speaker: "character", text: "Hello? Sorry." },
      { id: "SG_u", speaker: "you", text: "Hi Priya." },
    ]);
  });

  it("ends when the player ends it", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));
    act(() => room.agentJoins());

    await act(() => hook.result.current.stop());

    expect(room.disconnect).toHaveBeenCalled();
    expect(hook.result.current.phase).toBe("ended");
    expect(hook.result.current.endedByRoleplay).toBe(false);
  });

  it("ends when the roleplay leaves, and says so", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));
    act(() => room.agentJoins());

    await act(async () => room.agentLeaves());

    expect(hook.result.current.phase).toBe("ended");
    expect(hook.result.current.endedByRoleplay).toBe(true);
  });

  it("gives up when the roleplay never joins", async () => {
    vi.useFakeTimers();
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));

    await act(async () => {
      vi.advanceTimersByTime(AGENT_JOIN_TIMEOUT_MS);
    });

    expect(hook.result.current.error).toBe("noShow");
    expect(room.disconnect).toHaveBeenCalled();
    expect(hook.result.current.phase).toBe("ended");
  });

  it("stays on the catalog when the session can't be opened", async () => {
    mockStart.mockReturnValue({ unwrap: () => Promise.reject(new Error("503")) });
    const { room, hook } = setup();

    await act(() => hook.result.current.start(roleplay));

    expect(hook.result.current.phase).toBe("idle");
    expect(hook.result.current.error).toBe("start");
    expect(room.connect).not.toHaveBeenCalled();
  });

  it("leaves the room when the microphone is refused", async () => {
    const { room, hook } = setup();
    room.localParticipant.setMicrophoneEnabled.mockRejectedValueOnce(new Error("denied"));

    await act(() => hook.result.current.start(roleplay));

    expect(hook.result.current.error).toBe("microphone");
    expect(room.disconnect).toHaveBeenCalled();
    expect(hook.result.current.phase).toBe("ended");
  });

  it("mutes and unmutes", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));

    await act(() => hook.result.current.toggleMic());
    expect(hook.result.current.micEnabled).toBe(false);
    await act(() => hook.result.current.toggleMic());
    expect(room.localParticipant.isMicrophoneEnabled).toBe(true);
  });

  it("goes back to the catalog only once the session is over", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));
    act(() => room.agentJoins());

    act(() => hook.result.current.reset());
    expect(hook.result.current.phase).toBe("live");

    await act(() => hook.result.current.stop());
    act(() => hook.result.current.reset());
    expect(hook.result.current.phase).toBe("idle");
    expect(hook.result.current.roleplay).toBeNull();
    expect(hook.result.current.run).toBeNull();
  });

  it("leaves the room when the page closes", async () => {
    const { room, hook } = setup();
    await act(() => hook.result.current.start(roleplay));

    hook.unmount();

    expect(room.disconnect).toHaveBeenCalled();
  });
});
