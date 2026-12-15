import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 12-15 (owner): a question asked on Home is a chat of its own. Its page reads the chat back,
 * asking again carries it on, and an idea said in it opens the idea the chat became.
 */
const api = vi.hoisted(() => ({
  chat: { current: null as unknown },
  send: vi.fn(),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("@api/productHubFrontDoor", () => ({
  useGetHubQuestionChatQuery: () => ({ data: api.chat.current, isLoading: false, isError: false }),
  useUndoHubActionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("../home/composerSend", () => ({
  useSendFromComposer: () => ({ sendFromComposer: api.send, sending: false }),
}));
vi.mock("../home/HubComposerBox", () => ({
  appendSpoken: (a: string, b: string) => `${a} ${b}`.trim(),
  HubComposerBox: (p: {
    value: string;
    onChange: (v: string) => void;
    onSend: () => void;
    placeholder: string;
  }) => (
    <>
      <textarea
        placeholder={p.placeholder}
        value={p.value}
        onChange={e => p.onChange(e.target.value)}
      />
      <button type="button" onClick={p.onSend}>
        Send
      </button>
    </>
  ),
}));

const { QuestionChatPage } = await import("../home/QuestionChatPage");

const chat = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  title: "Who leads OPP-0142?",
  ideaId: null,
  turns: [
    {
      runId: "q1",
      words: "Who leads OPP-0142?",
      mode: "answer",
      status: "finished",
      text: "Asha leads it.",
      citations: [],
      at: "2026-12-15T08:08:00Z",
    },
  ],
  ...over,
});

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/chats/q1"]}>
      <Routes>
        <Route path="/product-hub/chats/:id" element={<QuestionChatPage />} />
        <Route path="/product-hub/ideas/:id" element={<p>idea page</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("a question chat (12-15)", () => {
  beforeEach(() => {
    api.chat.current = chat();
    api.send.mockReset();
  });

  it("reads the chat back: what was asked, and the Hub's answer", () => {
    renderAt();
    expect(screen.getByRole("heading", { name: "Who leads OPP-0142?" })).toBeTruthy();
    expect(screen.getAllByText("Who leads OPP-0142?").length).toBe(2);
    expect(screen.getByText("Asha leads it.")).toBeTruthy();
  });

  it("asking again sends it in this chat, and clears the box", async () => {
    api.send.mockResolvedValue({
      kind: "captured",
      result: { decisionId: "d2", reading: "question", answer: { chatId: "q1" } },
    });
    renderAt();
    const box = screen.getByPlaceholderText("Ask a follow-up, or describe an idea");
    fireEvent.change(box, { target: { value: "Since when?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.send).toHaveBeenCalledWith({
        chatId: "q1",
        text: "Since when?",
        source: "typed",
      }),
    );
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe(""));
  });

  it("an idea said here opens the idea the chat became", async () => {
    api.send.mockResolvedValue({
      kind: "captured",
      result: { decisionId: "d2", reading: "idea", capture: { idea: { id: "i9" } } },
    });
    renderAt();
    fireEvent.change(screen.getByPlaceholderText("Ask a follow-up, or describe an idea"), {
      target: { value: "Trainers need a one-click export" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("idea page")).toBeTruthy();
  });

  it("a chat that is an idea now opens the idea", () => {
    api.chat.current = chat({ ideaId: "i9" });
    renderAt();
    expect(screen.getByText("idea page")).toBeTruthy();
  });
});
