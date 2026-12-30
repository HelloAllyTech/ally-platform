import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Roadmap's own route, as the hook has always used it.
const roadmap = vi.hoisted(() => ({ dictate: vi.fn() }));
vi.mock("../../../api/roadmapV2Flow", () => ({
  useRoadmapDictateMutation: () => [roadmap.dictate, { isLoading: false }],
}));

const { useDictation } = await import("../../ProductHub/dictation/useDictation");

/** A recorder that yields one non-empty chunk when stopped. */
class FakeRecorder {
  static isTypeSupported = () => true;
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {}
  stop() {
    this.ondataavailable?.({ data: new Blob(["x"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

const record = async (result: { current: ReturnType<typeof useDictation> }) => {
  act(() => result.current.start());
  await waitFor(() => expect(result.current.state).toBe("recording"));
  act(() => result.current.stop());
};

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })),
    },
  });
  roadmap.dictate.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("useDictation transport", () => {
  it("sends to the Roadmap's route when no transport is given (unchanged)", async () => {
    roadmap.dictate.mockReturnValue({ unwrap: () => Promise.resolve({ text: "roadmap words" }) });
    const onText = vi.fn();
    const { result } = renderHook(() => useDictation({ code: "OPP-1", onText }));
    await record(result);
    await waitFor(() => expect(onText).toHaveBeenCalledWith("roadmap words"));
    const form = roadmap.dictate.mock.calls[0][0] as FormData;
    expect(form.get("code")).toBe("OPP-1");
  });

  it("sends to the given transport instead, and never to the Roadmap's route", async () => {
    const transport = vi.fn(async () => ({ text: "hub words" }));
    const onText = vi.fn();
    const { result } = renderHook(() => useDictation({ onText, transport }));
    await record(result);
    await waitFor(() => expect(onText).toHaveBeenCalledWith("hub words"));
    expect(transport).toHaveBeenCalledTimes(1);
    expect(roadmap.dictate).not.toHaveBeenCalled();
  });

  it("shows the same failure state when the transport fails", async () => {
    const transport = vi.fn(async () => {
      throw { status: 502 };
    });
    const { result } = renderHook(() => useDictation({ onText: vi.fn(), transport }));
    await record(result);
    await waitFor(() => expect(result.current.state).toBe("failed"));
  });
});
