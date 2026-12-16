import { configureStore } from "@reduxjs/toolkit";
import { StrictMode } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

/**
 * FX15 F8 (D-15): one box. A question card in the Copilot has no answer box of its own; the
 * message box at the bottom answers it, and says which question it answers.
 */
const h = vi.hoisted(() => ({
  send: vi.fn(),
  streaming: false,
  readOnly: false,
  messages: [] as unknown[],
  interview: null as unknown,
}));

vi.mock("react-markdown", () => ({ default: () => null }));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@hooks/useAssistantCopilotStream", () => ({
  useAssistantCopilotStream: () => ({
    messages: h.messages,
    isStreaming: h.streaming,
    send: h.send,
    stop: vi.fn(),
    retry: vi.fn(),
    hydrate: vi.fn(),
  }),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotCheckQuery: () => ({ data: undefined }),
  useSetAssistantCopilotReadingMutation: () => [vi.fn(), { isLoading: false }],
  useAddAssistantCopilotReviewNoticeMutation: () => [vi.fn(), { isLoading: false }],
  useGetAssistantCopilotThreadQuery: () => ({
    data: {
      sessionId: "s1",
      chatbotId: "b1",
      enabled: true,
      readOnly: h.readOnly,
      isAuthor: true,
      costLocked: false,
      firstVisit: false,
      lastVisitAt: null,
      messages: [],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useUndoAssistantChangeMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerAssistantCopilotConfirmationMutation: () => [
    () => ({ unwrap: () => Promise.resolve({ accepted: true, change: null }) }),
    { isLoading: false },
  ],
  useLazyGetAssistantInterviewQuery: () => [
    () => ({ unwrap: () => Promise.resolve(h.interview) }),
    { isFetching: false },
  ],
  useLazyGetAssistantCopilotCatchUpQuery: () => [vi.fn(), { isFetching: false }],
}));

// eslint-disable-next-line import/first
import { IV as INTERVIEW_COPY } from "@components/assistant-interview/copy";
// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const S = en.assistantCopilot;

const asking = (question: Record<string, unknown>) => [
  {
    id: "m1",
    serverId: "m1",
    role: "assistant",
    content: "",
    isStreaming: false,
    question: { id: "q1", prompt: "How can people give?", ...question },
  },
];

const renderPanel = () => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  return render(
    <StrictMode>
      <Provider store={store}>
        <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
      </Provider>
    </StrictMode>,
  );
};

const typeAndSend = (text: string) => {
  const box = screen.getByPlaceholderText(S.placeholderAnswerTo("How can people give?"));
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: "Enter" });
};

beforeEach(() => {
  h.send.mockReset();
  h.streaming = false;
  h.readOnly = false;
  h.messages = [];
  h.interview = null;
});

describe("AssistantCopilotPanel: one box answers the open question (FX15 D-15)", () => {
  it("a free-text question has no box of its own; the message box answers it", async () => {
    h.messages = asking({ kind: "freeText" });
    renderPanel();
    expect(screen.getByTestId("question-answer-below")).toBeTruthy();
    expect(screen.queryByPlaceholderText(en.agentChat.question.freeTextPlaceholder)).toBeNull();
    typeAndSend("UPI and cheque");
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        "UPI and cheque",
        expect.objectContaining({ questionId: "q1" }),
      ),
    );
  });

  it("a choice that takes your own answer has no Something else field; typed text is that answer", async () => {
    h.messages = asking({
      kind: "singleSelect",
      allowCustom: true,
      options: [
        { id: "all", label: "Spell out every way" },
        { id: "short", label: "Keep it short" },
      ],
    });
    renderPanel();
    expect(screen.queryByPlaceholderText(en.agentChat.question.addCustomPlaceholder)).toBeNull();
    // The options stay as shortcuts.
    expect(screen.getByText("Keep it short")).toBeTruthy();
    typeAndSend("UPI only");
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        "UPI only",
        expect.objectContaining({ questionId: "q1", answer: { customValues: ["UPI only"] } }),
      ),
    );
  });

  it("the card's own Skip for now typed in the box puts the topic off, not an answer", async () => {
    h.messages = asking({ kind: "freeText", interview: { topic: "rules", stage: "deeper" } });
    renderPanel();
    typeAndSend("skip for now");
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        INTERVIEW_COPY.skip,
        expect.objectContaining({ questionId: "q1", interview: { skip: "rules" } }),
      ),
    );
  });

  it("with no open question the box sends a plain message", async () => {
    renderPanel();
    const box = screen.getByPlaceholderText(S.placeholder);
    fireEvent.change(box, { target: { value: "make it warmer" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        "make it warmer",
        expect.not.objectContaining({ questionId: expect.anything() }),
      ),
    );
  });
});

describe("AssistantCopilotPanel: newest at the bottom, in view (FX15 F8 item 5)", () => {
  // jsdom has no layout: give the log a height so "scrolled to the end" means something.
  const sized = (log: HTMLElement, height: number) => {
    Object.defineProperty(log, "scrollHeight", { configurable: true, get: () => height });
    Object.defineProperty(log, "clientHeight", { configurable: true, get: () => 500 });
  };
  const scrollable = (log: HTMLElement) => {
    let top = 0;
    Object.defineProperty(log, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (v: number) => {
        top = v;
      },
    });
  };
  const turn = (id: string, role: "user" | "assistant", content: string) => ({
    id,
    serverId: id,
    role,
    content,
    isStreaming: false,
  });

  it("opens at the newest, follows a new message, and leaves a reader who scrolled up", () => {
    // The thread arrives after the first draw (hydrate), as it does for real.
    const { rerender } = renderPanel();
    const log = screen.getByTestId("copilot-log");
    scrollable(log);
    sized(log, 2000);
    h.messages = [
      turn("a1", "assistant", "Hi"),
      turn("u1", "user", "Hello"),
      turn("a2", "assistant", "Next: how can people give?"),
    ];
    rerender(
      <StrictMode>
        <Provider store={configureStore({ reducer: { assistantCopilot: slice.reducer } })}>
          <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
        </Provider>
      </StrictMode>,
    );
    expect(log.scrollTop).toBe(2000);

    // The owner scrolls up to read; a growing reply doesn't pull them down.
    log.scrollTop = 200;
    fireEvent.scroll(log);
    sized(log, 2400);
    h.messages = [
      ...h.messages.slice(0, -1),
      turn("a2", "assistant", "Next: how can people give? UPI…"),
    ];
    rerender(
      <StrictMode>
        <Provider store={configureStore({ reducer: { assistantCopilot: slice.reducer } })}>
          <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
        </Provider>
      </StrictMode>,
    );
    expect(log.scrollTop).toBe(200);

    // They send: back to the newest.
    h.messages = [...h.messages, turn("u2", "user", "UPI and cheque")];
    rerender(
      <StrictMode>
        <Provider store={configureStore({ reducer: { assistantCopilot: slice.reducer } })}>
          <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
        </Provider>
      </StrictMode>,
    );
    expect(log.scrollTop).toBe(2400);

    // At the end, a reply that adds a tall card at once is still followed (the donors run's miss).
    sized(log, 3400);
    h.messages = [...h.messages, turn("a3", "assistant", "Saved. Next: are donations tax-exempt?")];
    rerender(
      <StrictMode>
        <Provider store={configureStore({ reducer: { assistantCopilot: slice.reducer } })}>
          <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
        </Provider>
      </StrictMode>,
    );
    expect(log.scrollTop).toBe(3400);
  });

  it("at the end, follows growth that isn't a new message (a confirmed card's result)", async () => {
    h.messages = [turn("a1", "assistant", "Hi")];
    renderPanel();
    const log = screen.getByTestId("copilot-log");
    scrollable(log);
    sized(log, 1000);
    fireEvent.scroll(log); // at the end: 1000 - 500 - 0 > 160, so scroll there first
    log.scrollTop = 500;
    fireEvent.scroll(log);
    sized(log, 1600);
    const grown = document.createElement("p");
    grown.textContent = "Confirmed: Ways to give, 3 entries";
    log.appendChild(grown);
    await waitFor(() => expect(log.scrollTop).toBe(1600));
  });
});
