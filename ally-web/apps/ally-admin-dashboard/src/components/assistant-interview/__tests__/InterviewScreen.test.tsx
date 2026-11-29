import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

import slice from "@reducer/assistantCopilotReducer";
import type { InterviewState } from "@types";

const h = vi.hoisted(() => ({
  thread: null as unknown,
  exit: vi.fn(),
  finish: vi.fn(),
  sent: [] as unknown[],
  unwrapping: (fn: (arg: unknown) => unknown) => () => [
    (arg: unknown) => ({ unwrap: () => Promise.resolve(fn(arg)) }),
    { isLoading: false, isFetching: false },
  ],
}));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotThreadQuery: () => ({
    data: h.thread,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useExitAssistantInterviewMutation: h.unwrapping(arg => h.exit(arg)),
  useFinishAssistantInterviewMutation: h.unwrapping(arg => h.finish(arg)),
  useAddBookChunkMutation: h.unwrapping(() => ({})),
  useGetFirstWinStatusQuery: () => ({ data: { source: null, progress: null, questions: [] } }),
  useWriteFirstWinQuestionsMutation: h.unwrapping(() => ({ questions: [] })),
  useTestBotDraftMutation: h.unwrapping(() => ({})),
  useLazyGetCopilotPassageQuery: h.unwrapping(() => ({ passage: null })),
}));

// The stream: record what is sent, and say it was delivered.
vi.mock("@hooks/useAssistantCopilotStream", async () => {
  const { useDispatch, useSelector } = await import("react-redux");
  const { useCallback } = await import("react");
  const { assistantCopilotActions } = await import("@reducer/assistantCopilotReducer");
  return {
    useAssistantCopilotStream: (chatbotId: string) => {
      const dispatch = useDispatch();
      const thread = useSelector(
        (s: { assistantCopilot: { threads: Record<string, unknown> } }) =>
          s.assistantCopilot.threads[chatbotId] ?? { messages: [], isStreaming: false },
      ) as { messages: unknown[]; isStreaming: boolean };
      return {
        ...thread,
        // eslint-disable-next-line react-hooks/rules-of-hooks
        hydrate: useCallback(
          (rows: unknown[]) =>
            dispatch(assistantCopilotActions.hydrate({ chatbotId, rows: rows as never })),
          [dispatch, chatbotId],
        ),
        send: async (text: string, opts: unknown) => {
          h.sent.push({ text, opts });
          return true;
        },
        stop: vi.fn(),
        retry: vi.fn(),
      };
    },
  };
});

// eslint-disable-next-line import/first
import { INTERVIEW_COPY as IV, InterviewScreen, pendingQuestion } from "..";

const essentials = (done: string[] = [], later: string[] = []) =>
  ["purpose", "audience", "name", "language", "knowledge"].map(id => ({
    id,
    label: id,
    stage: "essentials" as const,
    done: done.includes(id) || later.includes(id),
    later: later.includes(id),
    skipped: false,
  }));

const state = (over: Partial<InterviewState> = {}): InterviewState => ({
  started: true,
  mode: "scratch",
  stage: "essentials",
  stageLabel: "Essentials",
  essentials: essentials(),
  essentialsDone: 0,
  essentialsTotal: 5,
  deeper: [],
  templateQuestions: [],
  next: {
    id: "purpose",
    label: "What it is for",
    stage: "essentials",
    ask: "what it is for",
    answerStyle: "typed",
    dontKnow: "suggest",
    position: 1,
    total: 5,
    revisit: false,
    current: null,
    hasDefault: false,
  },
  limitReached: false,
  unlocked: false,
  unlockReason: null,
  emergency: false,
  todo: [],
  filled: [],
  canFinish: false,
  finished: false,
  asked: { essentials: 1, deeper: 0 },
  limits: { essentials: 12, deeper: 8 },
  ...over,
});

const row = (over: Record<string, unknown>) => ({
  id: "r1",
  seq: 1,
  role: "assistant",
  content: null,
  author: null,
  createdBy: 1,
  at: "2026-11-29T00:00:00Z",
  deleted: false,
  streaming: false,
  questions: [],
  confirmations: [],
  tryIts: [],
  openSteps: [],
  changes: [],
  receipt: null,
  error: null,
  ...over,
});

void en;

const question = {
  id: "q1",
  prompt: "What should your assistant help people with?",
  kind: "freeText",
  interview: { topic: "purpose", stage: "essentials", position: 1, total: 5 },
};

const renderScreen = (s: InterviewState, onLeave = vi.fn()) => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  render(
    <Provider store={store}>
      <InterviewScreen
        chatbotId="b1"
        draftId="d1"
        state={s}
        bookEnabled
        addFiles={vi.fn()}
        addAddress={vi.fn()}
        refresh={vi.fn()}
        onLeave={onLeave}
      />
    </Provider>,
  );
  return { onLeave };
};

beforeEach(() => {
  h.sent = [];
  h.exit.mockReset();
  h.finish.mockReset();
  h.thread = { messages: [row({ questions: [question] })] };
});

describe("InterviewScreen", () => {
  it("shows where it stands, the lock, and one question with focus on its prompt", async () => {
    renderScreen(state());
    expect(screen.getByTestId("interview-stage")).toHaveTextContent(
      "Essentials 1 of 5 · then: Going deeper",
    );
    expect(screen.getByTestId("interview-locked")).toHaveTextContent(IV.locked(5));
    expect(screen.getByText(IV.filledEmpty)).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(question.prompt));
  });

  it('"I don\'t know yet" on an essential sends a skip step for that topic', async () => {
    renderScreen(state());
    fireEvent.click(await screen.findByTestId("interview-skip"));
    expect(screen.getByTestId("interview-skip")).toHaveTextContent(IV.dontKnow);
    expect(h.sent).toContainEqual({
      text: IV.dontKnow,
      opts: expect.objectContaining({ interview: { skip: "purpose" }, questionId: "q1" }),
    });
  });

  it("each answered essential has Change, which goes back to it", async () => {
    renderScreen(
      state({
        essentials: essentials(["purpose"]),
        essentialsDone: 1,
        filled: [{ id: "purpose", label: "purpose" }],
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: IV.change("purpose") }));
    expect(h.sent).toContainEqual({
      text: IV.change("purpose"),
      opts: expect.objectContaining({ interview: { revisit: "purpose" } }),
    });
  });

  it("at the knowledge essential: the three ways in, and Add later", async () => {
    renderScreen(
      state({
        next: { ...state().next!, id: "knowledge", dontKnow: "later", position: 5 },
      }),
    );
    expect(screen.getByTestId("interview-knowledge")).toBeInTheDocument();
    expect(screen.getByText(IV.knowledge.file)).toBeInTheDocument();
    expect(screen.getByLabelText(IV.knowledge.siteLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(IV.knowledge.textLabel)).toBeInTheDocument();
    expect(screen.getByTestId("interview-skip")).toHaveTextContent(IV.addLater);
  });

  it("unlocked at the essentials: ready to try, Try it now leaves for the test", async () => {
    const { onLeave } = renderScreen(
      state({ unlocked: true, unlockReason: "essentials", canFinish: true, essentialsDone: 5 }),
    );
    expect(screen.getByTestId("interview-ready")).toHaveTextContent(IV.ready);
    expect(screen.queryByTestId("interview-locked")).toBeNull();
    fireEvent.click(screen.getByTestId("interview-try"));
    expect(onLeave).toHaveBeenCalledWith("test");
  });

  it("credits out: the emergency exit opens the form with the answers kept", async () => {
    h.thread = {
      messages: [
        row({
          content: null,
          error: { code: "credits_required", message: "No credits." },
        }),
      ],
    };
    h.exit.mockReturnValue({ state: state({ unlocked: true }) });
    const { onLeave } = renderScreen(state());
    expect(await screen.findByTestId("interview-exit")).toHaveTextContent(IV.creditsOut);
    fireEvent.click(screen.getByRole("button", { name: IV.openForm }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith("form"));
    expect(h.exit).toHaveBeenCalledWith({ chatbotId: "b1", reason: "credits" });
  });
});

describe("pendingQuestion", () => {
  it("is the newest unanswered card, and none once the author has replied", () => {
    const card = { id: "a", role: "assistant" as const, content: "", question: question as never };
    expect(pendingQuestion([card])?.id).toBe("a");
    expect(pendingQuestion([card, { id: "u", role: "user", content: "x" }])).toBeNull();
    expect(pendingQuestion([{ ...card, answeredWith: "x" }])).toBeNull();
  });
});
