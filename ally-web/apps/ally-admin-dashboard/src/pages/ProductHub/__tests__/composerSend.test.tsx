import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Chunk 10f: every composer message goes through one function; the simple rule decides.
const api = vi.hoisted(() => ({ answer: vi.fn(), composer: vi.fn() }));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubInterview", () => ({
  useAnswerHubQuestionMutation: () => [api.answer, { isLoading: false }],
}));
vi.mock("@api/productHubFrontDoor", () => ({
  useSendHubComposerMutation: () => [api.composer, { isLoading: false }],
}));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { useSendFromComposer } = await import("../home/composerSend");

const ok = (v: unknown = {}) => ({ unwrap: () => Promise.resolve(v) });

beforeEach(() => {
  vi.clearAllMocks();
  api.answer.mockReturnValue(ok());
  api.composer.mockReturnValue(ok({ decisionId: "d1", reading: "idea" }));
});

describe("sendFromComposer (the simple rule)", () => {
  it("answers the waiting question when there is one", async () => {
    const { result } = renderHook(() => useSendFromComposer());
    let out;
    await act(async () => {
      out = await result.current.sendFromComposer({
        ideaId: "i1",
        questionId: "q1",
        text: " Trainers ",
      });
    });
    expect(out).toEqual({ kind: "answered" });
    expect(api.answer).toHaveBeenCalledWith({ ideaId: "i1", questionId: "q1", answer: "Trainers" });
    expect(api.composer).not.toHaveBeenCalled();
  });

  it("goes to the front door when nothing waits", async () => {
    const { result } = renderHook(() => useSendFromComposer());
    let out;
    await act(async () => {
      out = await result.current.sendFromComposer({ text: "Dark mode", source: "spoken" });
    });
    expect(out).toEqual({ kind: "captured", result: { decisionId: "d1", reading: "idea" } });
    expect(api.composer).toHaveBeenCalledWith({ words: "Dark mode", source: "spoken" });
    expect(api.answer).not.toHaveBeenCalled();
  });

  it("says so and reports failed when the send fails", async () => {
    api.answer.mockReturnValue({ unwrap: () => Promise.reject(new Error("x")) });
    const { result } = renderHook(() => useSendFromComposer());
    let out;
    await act(async () => {
      out = await result.current.sendFromComposer({ ideaId: "i1", questionId: "q1", text: "a" });
    });
    expect(out).toEqual({ kind: "failed" });
    expect(toast.error).toHaveBeenCalled();
  });
});
