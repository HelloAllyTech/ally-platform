import { configureStore } from "@reduxjs/toolkit";
import { StrictMode } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

/**
 * FX15 B-C4: a template interview in this pane stalled after its card was approved: no next
 * question, no Resume. Answering the last open card carries on when the interview has a next one.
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
import { IV } from "@components/assistant-interview/copy";
// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const S = en.assistantCopilot;

const card = (id: string) => ({
  id,
  field: "languages",
  label: "Languages",
  before: ["en"],
  after: ["en", "hi"],
  reason: "You said they write in Hindi.",
  live: false,
});

const withCards = (...ids: string[]) => [
  {
    id: "m1",
    serverId: "m1",
    role: "assistant",
    content: "Here is the change.",
    isStreaming: false,
    confirmations: ids.map(card),
  },
];

const interview = (next: unknown) => ({
  enabled: true,
  state: { started: true, finished: false, next },
});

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

beforeEach(() => {
  h.send.mockReset();
  h.streaming = false;
  h.readOnly = false;
  h.messages = [];
  h.interview = null;
});

describe("AssistantCopilotPanel interview carry-on (FX15 B-C4)", () => {
  it("asks for the next question once the last open card is answered", async () => {
    h.messages = withCards("k1");
    h.interview = interview({ id: "language" });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(IV.carryOn, {
        interview: { resume: true },
        context: { screen: "workspace" },
      }),
    );
  });

  it("waits while another card is still open", async () => {
    h.messages = withCards("k1", "k2");
    h.interview = interview({ id: "language" });
    renderPanel();
    fireEvent.click(screen.getAllByRole("button", { name: S.confirm.confirm })[0]);
    await new Promise(r => setTimeout(r, 20));
    expect(h.send).not.toHaveBeenCalled();
  });

  it("says nothing when a question asked beside the card is still waiting (FX15 F8)", async () => {
    h.messages = [
      ...withCards("k1"),
      {
        id: "m2",
        serverId: "m2",
        role: "assistant",
        content: "",
        isStreaming: false,
        question: { id: "q1", kind: "freeText", prompt: "What should its greeting say?" },
      },
    ];
    h.interview = interview({ id: "greeting" });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    await new Promise(r => setTimeout(r, 20));
    expect(h.send).not.toHaveBeenCalled();
  });

  it("says nothing when no interview has a next question", async () => {
    h.messages = withCards("k1");
    h.interview = interview(null);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    await new Promise(r => setTimeout(r, 20));
    expect(h.send).not.toHaveBeenCalled();
  });
});
