import { configureStore } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

/**
 * A request handed over by another screen (the knowledge book's passage actions) is sent once,
 * with its context over the panel's, never while a reply streams and never for a read-only member.
 */
const h = vi.hoisted(() => ({
  send: vi.fn(),
  streaming: false,
  readOnly: false,
}));

vi.mock("react-markdown", () => ({ default: () => null }));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@hooks/useAssistantCopilotStream", () => ({
  useAssistantCopilotStream: () => ({
    messages: [],
    isStreaming: h.streaming,
    send: h.send,
    stop: vi.fn(),
    retry: vi.fn(),
    hydrate: vi.fn(),
  }),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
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

const request = (id: string) => ({
  id,
  message: `${en.assistantCopilot.title}: please help me fix a passage.`,
  context: { screen: "knowledge", passageId: "p-1", ask: "fix" as const },
});

const renderPanel = (props: Partial<React.ComponentProps<typeof AssistantCopilotPanel>>) => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  const ui = (p: typeof props) => (
    <Provider store={store}>
      <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} {...p} />
    </Provider>
  );
  const view = render(ui(props));
  return { ...view, again: (p: typeof props) => view.rerender(ui(p)) };
};

beforeEach(() => {
  h.send.mockReset();
  h.streaming = false;
  h.readOnly = false;
});

describe("AssistantCopilotPanel request", () => {
  it("sends a handed-over request once, with the passage context over the panel's", () => {
    const first = request("r1");
    const view = renderPanel({ request: first });
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledWith(first.message, {
      context: { screen: "knowledge", passageId: "p-1", ask: "fix" },
    });
    view.again({ request: first });
    expect(h.send).toHaveBeenCalledTimes(1);
    view.again({ request: request("r2") });
    expect(h.send).toHaveBeenCalledTimes(2);
  });

  it("waits while a reply is streaming, then sends", () => {
    h.streaming = true;
    const view = renderPanel({ request: request("r1") });
    expect(h.send).not.toHaveBeenCalled();
    h.streaming = false;
    view.again({ request: request("r1") });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("never sends for a read-only member", () => {
    h.readOnly = true;
    renderPanel({ request: request("r1") });
    expect(h.send).not.toHaveBeenCalled();
  });
});
