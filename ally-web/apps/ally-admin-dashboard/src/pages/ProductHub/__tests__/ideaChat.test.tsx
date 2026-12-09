import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Chunk 10f: the idea page's interview is one chat with a composer fixed at the bottom.
const api = vi.hoisted(() => ({
  view: { current: undefined as unknown },
  answer: vi.fn(),
}));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeaQuery: () => ({
    data: {
      idea: {
        id: "i1",
        state: "in_interview",
        title: "More model provider options needed",
        words: "More model provider options will help us cut costs.",
        source: "typed",
        type: { id: "t", key: "improvement", name: "Improvement" },
        area: null,
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-09T10:00:00Z",
      },
      links: [],
      similar: [],
      opportunity: null,
    },
    isLoading: false,
  }),
  useHubDictateMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: api.view.current, isLoading: false }),
  useStartHubInterviewMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubQuestionMutation: () => [api.answer, { isLoading: false }],
  useNotSureHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSkipHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubRoadmap", () => ({ useGetHubOpportunityQuery: () => ({}) }));
// Chunk 10f: sendFromComposer also reaches the front door when no question waits.
vi.mock("@api/productHubFrontDoor", () => ({
  // Chunk 10f: the composer agent (the Hub setting), off unless a test turns it on.
  useGetHubComposerAgentQuery: () => ({ data: { on: false } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSendHubComposerMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({ DictationButton: () => null }));
vi.mock("../ActivityLog", () => ({ IdeaActivity: () => null }));
vi.mock("../needs-you/PassPanels", () => ({ PassPanel: () => null }));
vi.mock("../home/IdeaPieces", () => ({ IdeaPieces: () => null }));
vi.mock("../home/CaseSoFar", () => ({
  CaseProgress: () => null,
  CaseSoFar: () => <aside>Problem &amp; evidence so far</aside>,
}));
vi.mock("../home/IdeaParts", () => ({
  IdeaFacts: () => null,
  IdeaLink: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  IdeaStatusChip: () => <span>In interview</span>,
  SimilarIdeas: () => null,
  useStartIdea: () => ({ start: vi.fn(), starting: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { IdeaPage } = await import("../home/IdeaPage");

const question = {
  id: "q1",
  text: "Can you name the types of counsellors who'd notice it?",
  why: "",
  researchNote: null,
  format: "pick_one",
  options: [{ label: "Trainers building roleplays" }],
  checks: [{ key: "who", label: "Names the user group it affects" }],
  status: "asked",
  answer: null,
  createdAt: "2026-12-09T10:02:00Z",
  answeredAt: null,
};

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Problem & evidence", state: "open", checks: 8, met: 1 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: question,
  passed: [],
  stuck: [],
  history: [
    {
      ...question,
      id: "q0",
      text: "What's the main thing you want more providers for?",
      options: [],
      status: "answered",
      answer: "Mainly cost, and Indic-language quality.",
      createdAt: "2026-12-09T10:01:00Z",
    },
  ],
  research: [],
  ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
      <Routes>
        <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.answer.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("the idea page's interview is one chat (chunk 10f)", () => {
  it("shows the waiting question as the latest message, and answers it from the bottom composer", async () => {
    api.view.current = view();
    renderPage();
    const chat = screen.getByTestId("product-hub-interview");
    // The words sent, the earlier exchange, then the question last in the same thread.
    expect(within(chat).getByText(/help us cut costs/)).toBeTruthy();
    expect(within(chat).getByText("Mainly cost, and Indic-language quality.")).toBeTruthy();
    const messages = within(chat).getByTestId("product-hub-question");
    expect(chat.lastElementChild?.previousElementSibling).toBe(messages);
    expect(
      within(messages).getByRole("button", { name: "Trainers building roleplays" }),
    ).toBeTruthy();
    // No answer box inside the question: the composer is outside the chat, at the bottom.
    expect(within(chat).queryByRole("textbox")).toBeNull();
    const composer = screen.getByTestId("idea-composer");
    expect(screen.getByText("Problem & evidence so far")).toBeTruthy();

    const box = within(composer).getByLabelText("Your reply to the Hub's question");
    fireEvent.change(box, { target: { value: "Counsellors in Hindi and Tamil" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Counsellors in Hindi and Tamil",
      }),
    );
  });

  it("with no question waiting, says why in the chat and turns the composer off", () => {
    api.view.current = view({ current: null, working: true });
    renderPage();
    expect(screen.getByRole("status").textContent).toMatch(/Looking into what's already known/);
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText(/You can reply once it asks the next question/)).toBeTruthy();
    expect(screen.queryByTestId("product-hub-question")).toBeNull();
  });
});
