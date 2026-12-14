import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LabStartError, useLabCallSession } from "../useLabCallSession";

const roleplay = { id: "exam_stress", title: "Priya" };

describe("useLabCallSession (shared)", () => {
  it("keeps the server's words when a start is refused with a reason", async () => {
    const startSession = vi.fn(async () => {
      throw new LabStartError("This roleplay is being updated. Try again later.");
    });
    const { result } = renderHook(() => useLabCallSession({ startSession }));
    await act(async () => {
      await result.current.start(roleplay);
    });
    expect(result.current.phase).toBe("idle");
    expect(result.current.error).toBe("start");
    expect(result.current.errorDetail).toBe("This roleplay is being updated. Try again later.");
  });

  it("shows the generic words for any other failure", async () => {
    const startSession = vi.fn(async () => {
      throw new Error("network");
    });
    const { result } = renderHook(() => useLabCallSession({ startSession }));
    await act(async () => {
      await result.current.start(roleplay);
    });
    expect(result.current.errorDetail).toBeNull();
  });

  it("remembers the counselor's scenario session from the start", async () => {
    const room = {
      on: vi.fn().mockReturnThis(),
      registerTextStreamHandler: vi.fn(),
      connect: vi.fn(async () => {
        throw new Error("offline");
      }),
      localParticipant: { identity: "me" },
      remoteParticipants: new Map(),
      disconnect: vi.fn(async () => undefined),
    };
    const startSession = vi.fn(async () => ({
      token: "t",
      serverUrl: "wss://lk",
      sessionId: "ss-9",
    }));
    const { result } = renderHook(() =>
      useLabCallSession({ startSession, createRoom: () => room as never }),
    );
    await act(async () => {
      await result.current.start(roleplay);
    });
    expect(startSession).toHaveBeenCalledWith(roleplay, {});
    expect(result.current.sessionId).toBe("ss-9");
    expect(result.current.error).toBe("connection");
  });
});
