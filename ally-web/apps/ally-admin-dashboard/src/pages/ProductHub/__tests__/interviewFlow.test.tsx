import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InterviewFlow } from "../home/InterviewFlow";

const api = vi.hoisted(() => ({
  reply: { current: {} as Record<string, unknown> },
  answer: vi.fn(async () => ({})),
  start: vi.fn(async () => ({})),
  correct: vi.fn(async () => ({})),
  send: vi.fn(async () => ({})),
  decision: { current: {} as Record<string, unknown> },
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, m: string) => m }));
vi.mock("@api/productHubInterview", () => ({
  useAnswerHubQuestionMutation: () => [
    (a: unknown) => ({ unwrap: () => api.answer(a as never) }),
    { isLoading: false },
  ],
  useStartHubInterviewMutation: () => [
    (a: unknown) => ({ unwrap: () => api.start(a as never) }),
    { isLoading: false },
  ],
}));
vi.mock("@api/productHubOwnerDecisions", () => ({
  hubDraftChanged: vi.fn(),
  useAskHubDraftChangeMutation: () => [vi.fn(), {}],
  useGetHubDraftChangesQuery: () => ({}),
  useGetHubIdeaDraftQuery: () => ({}),
  useGetHubIdeaOwnerDecisionQuery: () => ({ data: api.decision.current }),
  useSendHubIdeaAgainMutation: () => [
    (a: unknown) => ({ unwrap: () => api.send(a as never) }),
    { isLoading: false },
  ],
  useCorrectHubDraftPartMutation: () => [
    (a: unknown) => ({ unwrap: () => api.correct(a as never) }),
    { isLoading: false },
  ],
}));
vi.mock("@api/productHubIdeas", () => ({ useHubIdeaActionMutation: () => [vi.fn(), {}] }));
vi.mock("../roadmap/PrdDocument", () => ({ PrdDocumentView: () => null }));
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

  it("offers what research found since, without touching what was typed", async () => {
    const found = { text: "Setup takes 12 minutes.", sourceLabel: "Usage" };
    api.reply.current = {
      data: { stillLooking: true },
      status: { kind: "question", card },
      card: { ...card, found },
    };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByTestId("still-looking")).toBeTruthy();
    const box = screen.getByLabelText("Or say it in your own words") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "New trainers." } });
    expect(box.value).toBe("New trainers.");
    fireEvent.click(screen.getByText("Add to my answer"));
    expect(box.value).toBe("New trainers. Setup takes 12 minutes.");
  });

  it("says the Hub is working when no question waits", () => {
    api.reply.current = { data: {}, status: { kind: "working" }, card: null };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByTestId("flow-working")).toBeTruthy();
  });

  it("says why it stopped and starts again, instead of spinning for ever", async () => {
    api.reply.current = { data: {}, status: { kind: "stopped", why: "It ran out." }, card: null };
    render(<InterviewFlow idea={idea} />);
    expect(screen.queryByTestId("flow-working")).toBeNull();
    expect(screen.getByText("It ran out.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    await waitFor(() => expect(api.start).toHaveBeenCalledWith("i-1"));
  });

  it("sends a pick with its explanation", async () => {
    const told = {
      ...card,
      options: [{ label: "Onboarding", description: "New learners give up in week one" }],
    };
    api.reply.current = { data: {}, status: { kind: "question", card: told }, card: told };
    render(<InterviewFlow idea={idea} />);
    fireEvent.click(screen.getByTestId("flow-option"));
    fireEvent.click(screen.getByTestId("flow-next"));
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith(
        expect.objectContaining({ answer: "Onboarding: New learners give up in week one" }),
      ),
    );
  });

  const part = (over: Record<string, unknown>) => ({
    pieceId: "p-1",
    key: "outcome",
    label: "Outcome",
    by: "agent",
    state: "answer",
    text: "Fewer learners give up.",
    sources: ["Analytics"],
    ...over,
  });

  it("counts only what the person is asked, then says the agent writes the rest", () => {
    api.reply.current = {
      data: { short: { clear: 3, total: 3 }, piece: { met: 3, checks: 8 } },
      status: { kind: "working" },
      card: null,
    };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("3");
    expect(screen.getByText(/writing the rest/)).toBeTruthy();
  });

  it("shows who wrote each part, lets the owner change the agent's, and sends it", async () => {
    api.reply.current = { data: {}, status: { kind: "ready", mine: true }, card: null };
    api.decision.current = {
      latest: null,
      canSend: true,
      owners: [],
      parts: [
        part({ key: "wont", label: "What we won't do", state: "conflict", text: "No dashboards" }),
        part({}),
        part({ key: "who", label: "Who", by: "person", text: "Trainers", sources: [] }),
      ],
    };
    render(<InterviewFlow idea={idea} />);
    expect(screen.getByText("Written by the agent")).toBeTruthy();
    expect(screen.getByText("Your words")).toBeTruthy();
    // A conflict is marked, not editable, and doesn't stop the send.
    expect(screen.getByText("Goes against the strategy")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Change/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Change Outcome" }));
    fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "They finish." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.correct).toHaveBeenCalledWith({
        ideaId: "i-1",
        ideaPieceId: "p-1",
        criterionKey: "outcome",
        words: "They finish.",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send to the product owner" }));
    await waitFor(() => expect(api.send).toHaveBeenCalledWith("i-1"));
  });

  it("says it is sent, and tells the panel so closing keeps it", () => {
    api.reply.current = { data: {}, status: { kind: "ready", mine: true }, card: null };
    api.decision.current = {
      latest: { status: "waiting" },
      canSend: false,
      parts: [],
      owners: [{ userId: 1, name: "Pat" }],
    };
    const onDone = vi.fn();
    render(<InterviewFlow idea={idea} onDone={onDone} />);
    expect(screen.getByTestId("owner-sent").textContent).toContain("Pat");
    expect(onDone).toHaveBeenCalled();
  });
});
