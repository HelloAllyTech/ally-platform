import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    data: { current: undefined as unknown },
    answer: mutation(),
    notSure: mutation(),
    pass: mutation(),
    sendBack: mutation(),
    read: mutation(),
  };
});

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: api.data.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAnswerHeldQuestionMutation: api.answer.hook,
  useNotSureHeldQuestionMutation: api.notSure.hook,
  usePassHubQuestionMutation: api.pass.hook,
  useSendBackHubQuestionMutation: api.sendBack.hook,
  useReadHubUpdatesMutation: api.read.hook,
  useGetHubPassPeopleQuery: () => ({
    data: {
      people: [
        { userId: 9, name: "Ravi Kumar", tags: ["Finance"], suggested: true, counts: "all" },
      ],
    },
    isLoading: false,
  }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { NeedsYouPage } = await import("../needs-you/NeedsYouPage");

const ok = () => ({ unwrap: () => Promise.resolve({}) });

const item = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  ideaId: "i1",
  ideaTitle: "Faster session notes",
  owner: { userId: 1, name: "Asha Rao" },
  question: {
    text: "How long do notes take after a session today?",
    why: "The case doesn't yet say how big the problem is.",
    researchNote: null,
    format: "choice",
    options: [{ label: "Under 10 minutes" }, { label: "Over 20 minutes" }],
  },
  checks: [{ key: "size", label: "How big it is" }],
  from: { userId: 1, name: "Asha Rao", note: "You ran the time study." },
  sentBack: false,
  chain: ["Asha Rao"],
  passes: 1,
  canPassOn: true,
  sendBackTo: { userId: 1, name: "Asha Rao" },
  whyYou: "Tagged Clinical, which this check asks for",
  counts: "all",
  credit: "Answered by Priya, Clinical",
  heldSince: null,
  piece: {
    name: "Opportunity case",
    state: "open",
    met: 2,
    total: 8,
    checks: [
      { key: "who", label: "Who it affects", verdict: "met", yours: false, quote: "Counsellors" },
      { key: "size", label: "How big it is", verdict: "missing", yours: true, quote: null },
    ],
  },
  otherPieces: [],
  related: [],
  ...over,
});

const page = (items: unknown[]) => ({ items, secondsPerCard: 30, updates: [], unread: 0 });

const renderPage = (path = "/product-hub/needs-you") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <NeedsYouPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of [api.answer, api.notSure, api.pass, api.sendBack, api.read])
    m.fn.mockReturnValue(ok());
});

describe("NeedsYouPage", () => {
  it("lands on the question, with why you and what the owner will see", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage();
    const card = screen.getByTestId("product-hub-held-question");
    expect(card.textContent).toMatch(/How long do notes take/);
    expect(card.textContent).toMatch(/Why you: Tagged Clinical/);
    expect(card.textContent).toMatch(/Asha Rao will see:/);
    expect(card.textContent).toMatch(/Answered by Priya, Clinical/);
    expect(screen.getByText("1 of 2 only you can answer")).toBeTruthy();
    expect(screen.getByText("About 30 seconds")).toBeTruthy();
    expect(screen.getByText("You ran the time study.")).toBeTruthy();
    // The next one is named, so the end is in sight.
    expect(screen.getByText("Second one?", { selector: "strong" })).toBeTruthy();
  });

  it("opens the card named in ?q=", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q2");
    expect(screen.getByTestId("product-hub-held-question").textContent).toMatch(/Second one\?/);
    expect(screen.getByText("2 of 2 only you can answer")).toBeTruthy();
  });

  it("answers with a quick pick", async () => {
    api.data.current = page([item()]);
    renderPage();
    expect(screen.getByText(/This is the last one/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Over 20 minutes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({ questionId: "q1", answer: "Over 20 minutes" }),
    );
  });

  it("passes it on, or sends it back to whoever passed it", async () => {
    api.data.current = page([item()]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Pass on…" }));
    fireEvent.click(screen.getByRole("radio", { name: /Ravi Kumar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pass it" }));
    await waitFor(() =>
      expect(api.pass.fn).toHaveBeenCalledWith(
        expect.objectContaining({ questionId: "q1", toUserId: 9 }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send back to Asha Rao" }));
    fireEvent.click(screen.getByRole("button", { name: "Send it back" }));
    await waitFor(() =>
      expect(api.sendBack.fn).toHaveBeenCalledWith(expect.objectContaining({ questionId: "q1" })),
    );
  });

  it("hides Pass on at the end of the chain", () => {
    api.data.current = page([item({ canPassOn: false })]);
    renderPage();
    expect(screen.queryByRole("button", { name: "Pass on…" })).toBeNull();
  });

  it("says you're all clear when nothing waits", () => {
    api.data.current = page([]);
    renderPage();
    expect(screen.getByTestId("product-hub-all-clear").textContent).toMatch(/You're all clear/);
    expect(screen.queryByTestId("product-hub-held-question")).toBeNull();
  });
});
