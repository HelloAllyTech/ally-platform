import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Decisions as the one inbox: the card an agent posted, one at a time. */
const api = vi.hoisted(() => ({
  next: { current: null as unknown },
  answer: vi.fn(),
  skip: vi.fn(),
  reopen: vi.fn(),
}));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubDecisionCards", () => ({
  useGetHubDecisionNextQuery: () => ({
    data: api.next.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubDecisionHistoryQuery: () => ({ data: [] }),
  useAnswerHubDecisionCardMutation: () => [api.answer, { isLoading: false }],
  useSkipHubDecisionCardMutation: () => [api.skip, { isLoading: false }],
  useReopenHubDecisionCardMutation: () => [api.reopen, { isLoading: false }],
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { DecisionStream } = await import("../needs-you/DecisionStream");

const card = {
  id: "c1",
  source: "strategy",
  title: "Keep the weekly cadence?",
  context: "Runs are weekly today.",
  options: [
    { key: "keep", label: "Keep it", consequence: "Runs stay weekly." },
    { key: "drop", label: "Drop it", consequence: "Runs become monthly." },
  ],
  recommendedKey: "keep",
  recommendedReason: "Weekly keeps the evidence fresh.",
  sources: [
    { label: "Strategy statement", url: "/product-hub/strategy" },
    { label: "Run log", url: "https://example.com/run" },
  ],
  allowFreeText: false,
  priority: "blocking",
  status: "open",
  answer: null,
  answeredAt: null,
  createdAt: "2026-12-18T09:00:00Z",
};

const renderIt = () =>
  render(
    <MemoryRouter>
      <DecisionStream whenEmpty={<p>old needs page</p>} />
    </MemoryRouter>,
  );

describe("Decisions, one card at a time", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.next.current = { card, position: 1, total: 3 };
    api.answer.mockReturnValue({ unwrap: () => Promise.resolve(card) });
    api.skip.mockReturnValue({ unwrap: () => Promise.resolve({ ok: true }) });
    api.reopen.mockReturnValue({ unwrap: () => Promise.resolve(card) });
  });

  it("shows one card with where it stands, who asked, and what it looked at", () => {
    renderIt();
    expect(screen.getAllByTestId("product-hub-stream-card")).toHaveLength(1);
    expect(screen.getByText(/Card 1 of 3 · Strategy Agent/)).toBeTruthy();
    expect(screen.getByText(/An agent is waiting on this/)).toBeTruthy();
    expect(screen.getByText("Keep the weekly cadence?")).toBeTruthy();
    expect(screen.getByText("Run log").closest("a")?.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("Strategy statement").closest("a")?.getAttribute("href")).toBe(
      "/product-hub/strategy",
    );
  });

  it("starts on the recommended option, and Decide sends it", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Decide" }));
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKey: "keep", text: undefined }),
    );
    expect(await screen.findByTestId("decision-answered")).toBeTruthy();
  });

  it("Undo reopens the card it just sent", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Decide" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.reopen).toHaveBeenCalledWith("c1"));
  });

  it("Later moves it to the back of the queue", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    await waitFor(() => expect(api.skip).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });

  it("says so, and keeps the card, when the decision doesn't go through", async () => {
    api.answer.mockReturnValue({ unwrap: () => Promise.reject(new Error("no")) });
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Decide" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByTestId("decision-answered")).toBeNull();
    expect(screen.getByTestId("product-hub-stream-card")).toBeTruthy();
  });

  it("falls through to what Decisions showed before when no card waits", () => {
    api.next.current = { card: null, position: 0, total: 0 };
    renderIt();
    expect(screen.getByText("old needs page")).toBeTruthy();
    expect(screen.queryByTestId("product-hub-stream-card")).toBeNull();
  });
});
