import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InterviewFlow } from "../home/InterviewFlow";

const api = vi.hoisted(() => ({
  reply: { current: {} as Record<string, unknown> },
  answer: vi.fn(async () => ({})),
  accept: vi.fn(async () => ({ code: "OPP-0042" })),
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, m: string) => m }));
vi.mock("@api/productHubInterview", () => ({
  useAnswerHubQuestionMutation: () => [
    (a: unknown) => ({ unwrap: () => api.answer(a as never) }),
    { isLoading: false },
  ],
  useAcceptHubOpportunityMutation: () => [
    (a: unknown) => ({ unwrap: () => api.accept(a as never) }),
    { isLoading: false },
  ],
}));
vi.mock("../home/IdeaInterview", () => ({ useInterviewReply: () => api.reply.current }));
vi.mock("../HubControls", () => ({
  InlineLoading: ({ description }: { description: string }) => <p>{description}</p>,
  TextArea: (p: {
    labelText: string;
    value: string;
    onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
  }) => <textarea aria-label={p.labelText} value={p.value} onChange={p.onChange} />,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const idea = { id: "i-1" } as never;
const card = {
  id: "q-1",
  text: "Who does this affect?",
  why: "So we know the group",
  researchNote: null,
  options: [{ label: "Trainers" }, { label: "Learners" }],
};

describe("the Full Opportunity interview as a form", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows one question with lettered choices and sends the picked one", async () => {
    api.reply.current = {
      data: { piece: { met: 2, checks: 8 } },
      status: { kind: "question", card },
      card,
    };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByText("Who does this affect?")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
    expect((screen.getByTestId("flow-next") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByTestId("flow-option")[1]);
    fireEvent.click(screen.getByTestId("flow-next"));
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith({
        ideaId: "i-1",
        questionId: "q-1",
        answer: "Learners",
      }),
    );
  });

  it("says the Hub is working when no question waits", () => {
    api.reply.current = { data: {}, status: { kind: "working" }, card: null };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByTestId("flow-working")).toBeTruthy();
  });

  it("only offers to make it an Opportunity once every check is clear, to its owner", async () => {
    api.reply.current = { data: {}, status: { kind: "ready", mine: true }, card: null };
    render(<InterviewFlow idea={idea} />);
    fireEvent.click(screen.getByRole("button", { name: "Make it an Opportunity" }));
    await waitFor(() => expect(screen.getByText(/OPP-0042/)).toBeTruthy());
    expect(api.accept).toHaveBeenCalledWith("i-1");
  });
});
