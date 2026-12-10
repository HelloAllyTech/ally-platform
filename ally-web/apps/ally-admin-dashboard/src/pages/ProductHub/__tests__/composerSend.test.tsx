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
const agent = vi.hoisted(() => ({ on: false, turn: vi.fn() }));
vi.mock("@api/productHubFrontDoor", () => ({
  useSendHubComposerMutation: () => [api.composer, { isLoading: false }],
  useGetHubComposerAgentQuery: () => ({ data: { on: agent.on } }),
  useSendHubComposerTurnMutation: () => [agent.turn, { isLoading: false }],
}));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { useSendFromComposer } = await import("../home/composerSend");

const ok = (v: unknown = {}) => ({ unwrap: () => Promise.resolve(v) });

beforeEach(() => {
  vi.clearAllMocks();
  agent.on = false;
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
    expect(out).toEqual({
      kind: "captured",
      result: { decisionId: "d1", reading: "idea" },
      context: expect.any(Object),
    });
    // With where it was typed, in case the Hub reads it as a bug (chunk 10l).
    expect(api.composer).toHaveBeenCalledWith({
      words: "Dark mode",
      source: "spoken",
      context: expect.objectContaining({ screen: expect.any(String) }),
    });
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

describe("sendFromComposer with the composer agent on (the Hub setting)", () => {
  const turn = { id: "t1", reply: "Started 'Dark mode' as its own idea.", actions: [] };

  it("sends a message in an idea's chat to the agent, never answering or capturing itself", async () => {
    agent.on = true;
    agent.turn.mockReturnValue(ok({ turn, captures: [] }));
    const { result } = renderHook(() => useSendFromComposer());
    let out;
    await act(async () => {
      out = await result.current.sendFromComposer({
        ideaId: "i1",
        questionId: "q1",
        text: "Trainers. Also dark mode.",
      });
    });
    expect(out).toEqual({ kind: "agent", turn, captures: [] });
    expect(agent.turn).toHaveBeenCalledWith({
      words: "Trainers. Also dark mode.",
      source: "typed",
      ideaId: "i1",
      questionId: "q1",
    });
    expect(api.answer).not.toHaveBeenCalled();
    expect(api.composer).not.toHaveBeenCalled();
  });

  it("with no idea in view, the front door still reads it (ideas, questions, requests)", async () => {
    agent.on = true;
    const { result } = renderHook(() => useSendFromComposer());
    await act(async () => {
      await result.current.sendFromComposer({ text: "What's waiting on me?" });
    });
    expect(api.composer).toHaveBeenCalled();
    expect(agent.turn).not.toHaveBeenCalled();
  });
});
