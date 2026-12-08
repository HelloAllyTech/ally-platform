import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    view: { current: undefined as unknown },
    polling: { current: 0 as number | undefined },
    start: mutation(),
    answer: mutation(),
    notSure: mutation(),
    skip: mutation(),
  };
});

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: (_id: string, opts: { pollingInterval?: number }) => {
    api.polling.current = opts?.pollingInterval;
    return { data: api.view.current, isLoading: false };
  },
  useStartHubInterviewMutation: api.start.hook,
  useAnswerHubQuestionMutation: api.answer.hook,
  useNotSureHubQuestionMutation: api.notSure.hook,
  useSkipHubQuestionMutation: api.skip.hook,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { IdeaInterview } = await import("../home/IdeaInterview");

const ok = () => ({ unwrap: () => Promise.resolve({}) });

const card = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  text: "When did a counsellor last lose time on notes?",
  why: "The case doesn't yet say who this affects.",
  researchNote: null,
  format: "open",
  options: [],
  checks: [{ key: "who_it_affects", label: "Who it affects" }],
  status: "asked",
  answer: null,
  createdAt: "2026-12-08T00:00:00Z",
  answeredAt: null,
  ...over,
});

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Opportunity case", state: "open", checks: 8, met: 2 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: card(),
  history: [],
  research: [],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of [api.start, api.answer, api.notSure, api.skip]) m.fn.mockReturnValue(ok());
});

describe("IdeaInterview", () => {
  it("shows nothing until the interview has started", () => {
    api.view.current = view({ waitingFor: "start", current: null });
    const { container } = render(<IdeaInterview ideaId="i1" />);
    expect(container.firstChild).toBeNull();
  });

  it("shows one card with why, and sends the owner's words", async () => {
    api.view.current = view();
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText(/When did a counsellor/)).toBeTruthy();
    expect(screen.getByText(/doesn't yet say who/)).toBeTruthy();
    expect(screen.getByText("2 of 8 checks met")).toBeTruthy();
    const answer = screen.getByRole("button", { name: "Answer" }) as HTMLButtonElement;
    expect(answer.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: " Last week " } });
    fireEvent.click(answer);
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Last week",
      }),
    );
  });

  it("quick picks fill the text box; the owner can still edit", () => {
    api.view.current = view({
      current: card({ format: "pick_one", options: [{ label: "Daily" }] }),
    });
    render(<IdeaInterview ideaId="i1" />);
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect((screen.getByLabelText("Your answer") as HTMLTextAreaElement).value).toBe("Daily");
  });

  it("shows what research found on a confirm card", () => {
    api.view.current = view({ current: card({ researchNote: "Only counsellors use notes." }) });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText("Only counsellors use notes.")).toBeTruthy();
  });

  it("Not sure takes an optional note; Skip sends nothing else", async () => {
    api.view.current = view();
    render(<IdeaInterview ideaId="i1" />);
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.notSure.fn).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        note: undefined,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() =>
      expect(api.skip.fn).toHaveBeenCalledWith({ ideaId: "i1", questionId: "q1" }),
    );
  });

  it("says it is working and polls while a pass runs", () => {
    api.view.current = view({ working: true, current: null });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByRole("status").textContent).toMatch(/Looking into/);
    expect(api.polling.current).toBe(4000);
  });

  it("offers Start again after a failed pass", async () => {
    api.view.current = view({
      current: null,
      lastRun: { pass: "deep", status: "failed", error: "x", outcome: null, finishedAt: null },
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText(/stopped before/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    await waitFor(() => expect(api.start.fn).toHaveBeenCalledWith("i1"));
  });

  it("asks nothing once the case is locked", () => {
    api.view.current = view({
      piece: { id: "p1", name: "Opportunity case", state: "locked", checks: 8, met: 8 },
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.queryByTestId("product-hub-question")).toBeNull();
    expect(screen.getByText(/is complete/)).toBeTruthy();
  });
});
