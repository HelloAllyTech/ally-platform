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
    expect(screen.getByTestId("interview-stage")).toHaveTextContent("Step 1 of 5 · What it is for");
    expect(screen.getByTestId("interview-locked")).toHaveTextContent(IV.afterEssentials);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    // The steps, in the order asked, the current one marked.
    const steps = screen.getByTestId("interview-strip");
    expect(steps.querySelectorAll("li")).toHaveLength(5);
    expect(steps.querySelector('[aria-current="step"]')).toHaveTextContent("purpose");
    await waitFor(() => expect(document.activeElement?.textContent).toBe(question.prompt));
  });

  it("one box and one row: Next is off until something is typed, then sends the answer", async () => {
    renderScreen(state());
    const next = await screen.findByTestId("interview-next");
    expect(next).toBeDisabled();
    // The old second and third places to answer are gone until asked for.
    expect(screen.queryByPlaceholderText(IV.composerLabel)).toBeNull();
    const box = screen.getByRole("textbox", { name: question.prompt });
    fireEvent.change(box, { target: { value: "Help carers find respite" } });
    expect(next).toBeEnabled();
    const row = next.closest('[role="group"]') as HTMLElement;
    expect(row).toHaveTextContent(IV.suggest);
    expect(row).toHaveTextContent(IV.dontKnow);
    fireEvent.click(next);
    expect(h.sent).toContainEqual({
      text: "Help carers find respite",
      opts: expect.objectContaining({ questionId: "q1" }),
    });
  });

  it("Enter sends; Shift+Enter does not", async () => {
    renderScreen(state());
    const box = await screen.findByRole("textbox", { name: question.prompt });
    fireEvent.change(box, { target: { value: "Carers" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(h.sent).toHaveLength(0);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(h.sent).toContainEqual({
      text: "Carers",
      opts: expect.objectContaining({ questionId: "q1" }),
    });
  });

  it("Suggest a few asks the copilot, settling the open card", async () => {
    renderScreen(state());
    fireEvent.click(await screen.findByRole("button", { name: IV.suggest }));
    expect(h.sent).toContainEqual({
      text: IV.suggest,
      opts: expect.objectContaining({ questionId: "q1" }),
    });
  });

  it("suggestions are chips that fill the box; Next sends the pick as that option", async () => {
    h.thread = {
      messages: [
        row({
          questions: [
            {
              ...question,
              id: "q2",
              kind: "singleSelect",
              allowCustom: true,
              options: [
                { id: "a", label: "Respite for carers" },
                { id: "b", label: "Benefits advice", recommended: true },
              ],
            },
          ],
        }),
      ],
    };
    renderScreen(state());
    fireEvent.click(await screen.findByRole("button", { name: /Benefits advice/ }));
    const box = screen.getByRole("textbox", { name: question.prompt });
    expect(box).toHaveValue("Benefits advice");
    fireEvent.click(screen.getByTestId("interview-next"));
    expect(h.sent).toContainEqual({
      text: "Benefits advice",
      opts: expect.objectContaining({ questionId: "q2", answer: { selectedOptionIds: ["b"] } }),
    });
  });

  it("an edited suggestion is sent as the author's own words", async () => {
    h.thread = {
      messages: [
        row({
          questions: [
            {
              ...question,
              id: "q3",
              kind: "singleSelect",
              allowCustom: true,
              options: [{ id: "a", label: "Respite for carers" }],
            },
          ],
        }),
      ],
    };
    renderScreen(state());
    fireEvent.click(await screen.findByRole("button", { name: /Respite for carers/ }));
    const box = screen.getByRole("textbox", { name: question.prompt });
    fireEvent.change(box, { target: { value: "Respite for young carers" } });
    fireEvent.click(screen.getByTestId("interview-next"));
    expect(h.sent).toContainEqual({
      text: "Respite for young carers",
      opts: expect.objectContaining({
        questionId: "q3",
        answer: { customValues: ["Respite for young carers"] },
      }),
    });
  });

  it("the copilot box opens in place only when asked, instead of the answer box", async () => {
    renderScreen(state());
    const toggle = await screen.findByTestId("interview-ask-copilot");
    expect(toggle).toHaveTextContent(IV.askCopilot);
    fireEvent.click(toggle);
    expect(screen.getByPlaceholderText(IV.composerLabel)).toBeInTheDocument();
    expect(screen.queryByTestId("interview-next")).toBeNull();
    expect(screen.getByRole("heading", { name: question.prompt })).toBeInTheDocument();
    expect(toggle).toHaveTextContent(IV.answerHere);
    fireEvent.click(toggle);
    expect(screen.getByTestId("interview-next")).toBeInTheDocument();
  });

  it("a failed turn shows its reason in full, with a way to try again", async () => {
    h.thread = {
      messages: [row({ content: null, error: { code: "x", message: "The copilot timed out." } })],
    };
    renderScreen(state());
    expect(await screen.findByText("The copilot timed out.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: IV.tryAgain })).toBeInTheDocument();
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

  it("each answered essential is a ticked step that goes back to it", async () => {
    renderScreen(
      state({
        essentials: essentials(["purpose"]),
        essentialsDone: 1,
        filled: [{ id: "purpose", label: "purpose" }],
        next: { ...state().next!, id: "audience", label: "Who it serves", position: 2 },
      }),
    );
    expect(screen.getByTestId("interview-stage")).toHaveTextContent("Step 2 of 5 · Who it serves");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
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

// RX1 C8d: a turn that only said a document is still being read used to stall the interview.
describe("InterviewScreen carries on after a turn that asked nothing", () => {
  const unlockedAtTone = (over: Partial<InterviewState> = {}) =>
    state({
      unlocked: true,
      unlockReason: "essentials",
      canFinish: true,
      essentialsDone: 5,
      stage: "deeper",
      next: {
        id: "tone",
        label: "Tone",
        stage: "deeper",
        ask: "how it should sound",
        answerStyle: "options",
        dontKnow: "todo",
        position: 1,
        total: 5,
        revisit: false,
        current: "warm",
        hasDefault: true,
      },
      ...over,
    });
  const stalled = () => ({
    messages: [row({ id: "r2", content: "Your document is still being read." })],
  });
  const mount = (s: InterviewState) => {
    const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
    const view = (next: InterviewState) => (
      <Provider store={store}>
        <InterviewScreen
          chatbotId="b1"
          draftId="d1"
          state={next}
          bookEnabled
          addFiles={vi.fn()}
          addAddress={vi.fn()}
          refresh={vi.fn()}
          onLeave={vi.fn()}
        />
      </Provider>
    );
    const r = render(view(s));
    return { rerender: (next: InterviewState) => r.rerender(view(next)) };
  };
  const carryOns = () =>
    (h.sent as { text: string; opts: { interview?: { resume?: boolean } } }[]).filter(
      x => x.text === IV.carryOn && x.opts.interview?.resume,
    );

  it("asks for the next question once the form is unlocked, too", async () => {
    h.thread = stalled();
    mount(unlockedAtTone({ sourcesReading: 1 }));
    await waitFor(() => expect(carryOns()).toHaveLength(1));
  });

  it("asks once, and once more when the documents are ready, never in a loop", async () => {
    h.thread = stalled();
    const { rerender } = mount(unlockedAtTone({ sourcesReading: 1 }));
    await waitFor(() => expect(carryOns()).toHaveLength(1));
    // The copilot again asked nothing: no second carry-on in a row.
    h.thread = { messages: [row({ id: "r3", content: "Still being read." })] };
    rerender(unlockedAtTone({ sourcesReading: 1, asked: { essentials: 5, deeper: 0 } }));
    await new Promise(r => setTimeout(r, 20));
    expect(carryOns()).toHaveLength(1);
    // The documents are ready: it asks again.
    rerender(unlockedAtTone({ sourcesReading: 0 }));
    await waitFor(() => expect(carryOns()).toHaveLength(2));
  });

  it("does not ask when nothing is left", async () => {
    h.thread = stalled();
    mount(unlockedAtTone({ next: null, stage: "done" }));
    await new Promise(r => setTimeout(r, 20));
    expect(carryOns()).toHaveLength(0);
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
