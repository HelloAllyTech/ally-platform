import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

/**
 * FX21 (AF1 full test): TA-10, "Reply yourself" was refused with a 403 before the responder
 * agreement showed; TA-11, an open chat refetched itself on its own "read" event (463 requests),
 * and the Demos access check toasted a 403 for builders held to one organisation.
 */
const h = vi.hoisted(() => ({
  takeOver: vi.fn(),
  dispatch: vi.fn(),
  events: [] as { type: string; data: unknown }[],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetInboxThreadQuery: () => ({
    data: {
      id: "c1",
      chatbotId: "b1",
      assistant: "Sunrise Mind",
      channel: "web",
      visitor: "Asha",
      preview: "",
      lastMessageAt: "2026-11-09T10:00:00.000Z",
      unread: 0,
      state: "needs_person",
      needsPersonReason: "asked",
      heldBy: null,
      safety: false,
      intake: [],
      replyWindowClosesAt: null,
      messages: [],
    },
    isLoading: false,
  }),
  useTakeOverMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(h.takeOver(args)) }),
    { isLoading: false },
  ],
  useHandBackMutation: () => [vi.fn(), { isLoading: false }],
  useReplyInInboxMutation: () => [vi.fn(), { isLoading: false }],
  useAttachInInboxMutation: () => [vi.fn(), { isLoading: false }],
  useAddCheckupCaseMutation: () => [vi.fn(), { isLoading: false }],
  useReportSafetyReplyMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("react-redux", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDispatch: () => h.dispatch,
}));
vi.mock("@hooks/chatStream/fetchWithReauth", () => ({
  fetchWithReauth: vi.fn(async () => ({ ok: true, body: {} })),
}));
vi.mock("@hooks/chatStream/sse", () => ({
  readSse: vi.fn(async (_body: unknown, onEvent: (e: unknown) => void) => {
    h.events.forEach(onEvent);
    // Then the stream stays open until the test ends.
    await new Promise(() => undefined);
  }),
}));
vi.mock("../MemoryPanel", () => ({ MemoryPanel: () => null }));

// eslint-disable-next-line import/first
import { INBOX_LISTS } from "@api";
// eslint-disable-next-line import/first
import { TAG_TYPES } from "@constants";

// eslint-disable-next-line import/first
import { AgreementGateContext } from "../../AssistantHome/agreement/context";
// eslint-disable-next-line import/first
import { ChatView } from "../ChatView";
// eslint-disable-next-line import/first
import { INBOX } from "../copy";
// eslint-disable-next-line import/first
import { useInboxStream } from "../useInboxStream";

const chat = (gate: React.ContextType<typeof AgreementGateContext>) =>
  render(
    <MemoryRouter>
      <AgreementGateContext.Provider value={gate}>
        <ChatView chatbotId="b1" id="c1" me={7} />
      </AgreementGateContext.Provider>
    </MemoryRouter>,
  );

describe("FX21 TA-10: Reply yourself and the responder agreement", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the agreement first, with no refused request, and takes over once accepted", async () => {
    let accepted: (() => void) | undefined;
    const require = vi.fn((then?: () => void) => {
      accepted = then;
    });
    chat({ require, needed: true });
    fireEvent.click(screen.getByText(INBOX.takeOver));
    expect(require).toHaveBeenCalledTimes(1);
    expect(h.takeOver).not.toHaveBeenCalled();

    act(() => accepted?.());
    await waitFor(() => expect(h.takeOver).toHaveBeenCalledWith({ chatbotId: "b1", id: "c1" }));
  });

  it("already accepted (or not known): takes over straight away", async () => {
    const require = vi.fn();
    chat({ require, needed: false });
    fireEvent.click(screen.getByText(INBOX.takeOver));
    await waitFor(() => expect(h.takeOver).toHaveBeenCalledTimes(1));
    expect(require).not.toHaveBeenCalled();
  });
});

describe("FX21 TA-11: the open chat isn't refetched by its own read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  const Stream: React.FC = () => {
    useInboxStream(() => undefined);
    return null;
  };

  const invalidated = () =>
    h.dispatch.mock.calls.map(([action]) => (action as { payload?: unknown }).payload);

  it("a read refreshes the list and counts only", async () => {
    h.events = [{ type: "read", data: { chatbotId: "b1", conversationId: "c1" } }];
    render(<Stream />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(invalidated()).toEqual([[INBOX_LISTS]]);
    expect(INBOX_LISTS).toEqual({ type: TAG_TYPES.INBOX, id: "LISTS" });
    vi.useRealTimers();
  });

  it("a new message refreshes everything, the open chat included", async () => {
    h.events = [
      { type: "read", data: { chatbotId: "b1", conversationId: "c1" } },
      { type: "message", data: { chatbotId: "b1", conversationId: "c1" } },
    ];
    render(<Stream />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(invalidated()).toEqual([[TAG_TYPES.INBOX]]);
    vi.useRealTimers();
  });
});

describe("FX21 TA-11: Demos access never toasts a 403", () => {
  it("is one of the reads whose refusal is expected and handled", async () => {
    const { silentForbiddenReads } = await import("../../../api/baseApi");
    expect(silentForbiddenReads()).toContain("/v1/demos/access");
  });
});
