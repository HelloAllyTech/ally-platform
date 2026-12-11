import { configureStore } from "@reduxjs/toolkit";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

/**
 * TE1 UI (11 Dec): an empty conversation shows the one-line hint and four example asks; each is
 * sent as the person's own message through the panel's send. They go once there are messages.
 * The panel has no "Copilot" heading of its own: the title around it already says it.
 */
const h = vi.hoisted(() => ({
  send: vi.fn(),
  messages: [] as unknown[],
  readOnly: false,
}));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@hooks/useAssistantCopilotStream", () => ({
  useAssistantCopilotStream: () => ({
    messages: h.messages,
    isStreaming: false,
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
  useAnswerAssistantCopilotConfirmationMutation: () => [vi.fn(), { isLoading: false }],
  useLazyGetAssistantCopilotCatchUpQuery: () => [vi.fn(), { isFetching: false }],
}));

// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const S = en.assistantCopilot;
const EXAMPLES = [
  "What should I do next?",
  "Change the greeting",
  "Add our opening hours",
  "Why did it answer that?",
];

const renderPanel = () => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  return render(
    <Provider store={store}>
      <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
    </Provider>,
  );
};

beforeEach(() => {
  h.send.mockReset();
  h.messages = [];
  h.readOnly = false;
});

describe("AssistantCopilotPanel empty state (TE1 UI)", () => {
  it("shows the hint and the four example asks when the conversation is empty", () => {
    renderPanel();
    expect(screen.getByText(S.empty)).toBeInTheDocument();
    const group = screen.getByRole("group", { name: S.examples.label });
    expect(
      within(group)
        .getAllByRole("button")
        .map(b => b.textContent),
    ).toEqual(EXAMPLES);
    // Catch me up and Check my bot stay as they were.
    expect(screen.getByRole("button", { name: S.catchUp.button })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.check.button })).toBeInTheDocument();
  });

  it.each(EXAMPLES)("sends “%s” as the person's own message", text => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: text }));
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledWith(text, {
      context: { screen: "workspace" },
      learn: expect.any(Boolean),
    });
  });

  it("hides the examples once there are messages", () => {
    h.messages = [{ id: "u1", role: "user", content: "Hello", isStreaming: false }];
    renderPanel();
    expect(screen.queryByTestId("copilot-examples")).toBeNull();
    expect(screen.queryByText(S.empty)).toBeNull();
  });

  it("offers no examples to a read-only member", () => {
    h.readOnly = true;
    renderPanel();
    expect(screen.queryByTestId("copilot-examples")).toBeNull();
  });

  it("has no Copilot heading of its own", () => {
    renderPanel();
    expect(screen.queryByRole("heading", { name: S.title })).toBeNull();
    // The section is still named for screen readers.
    expect(screen.getByTestId("assistant-copilot")).toHaveAttribute("aria-label", S.title);
  });
});
