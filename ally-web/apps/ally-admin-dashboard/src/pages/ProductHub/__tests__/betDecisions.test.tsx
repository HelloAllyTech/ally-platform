import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The product owner's "outside the strategy bets" card in Needs you. */
const api = vi.hoisted(() => ({ decide: vi.fn() }));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubBetDecisions", () => ({
  useDecideHubBetMutation: () => [api.decide, { isLoading: false }],
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { NeedsOverview } = await import("../needs-you/NeedsOverview");

const data = {
  items: [],
  secondsPerCard: 40,
  updates: [],
  unread: 0,
  betDecisions: [
    {
      id: "b1",
      ideaId: "i1",
      ideaTitle: "Quiz scores for funder reports",
      ownerName: "Sam",
      criterionKey: "names_bet",
      reason: "Funders ask for it every quarter",
      createdAt: "2026-12-08T03:00:00Z",
    },
  ],
};

const renderIt = () =>
  render(
    <MemoryRouter>
      <NeedsOverview data={data as never} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.decide.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("Outside the strategy bets", () => {
  it("asks a direct question with the owner's reason, and counts it as waiting", () => {
    renderIt();
    expect(
      screen.getByText(
        '"Quiz scores for funder reports" doesn\'t name a strategy bet. Accept it as worth doing outside the bets?',
      ),
    ).toBeTruthy();
    expect(screen.getByText("Funders ask for it every quarter")).toBeTruthy();
    expect(screen.getByText("1 waiting on you · newest first")).toBeTruthy();
  });

  it("Accept sends the decision", async () => {
    renderIt();
    fireEvent.click(screen.getByText("Accept: worth doing outside the bets"));
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith({ decisionId: "b1", accept: true, note: undefined }),
    );
    expect(toast.success).toHaveBeenCalledWith("Accepted. The interview carries on.");
  });

  it("Decline takes an optional note, then sends", async () => {
    renderIt();
    fireEvent.click(screen.getByText("Decline: it should name a bet"));
    expect(api.decide).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Why it should name a bet (optional)"), {
      target: { value: "It serves the reporting bet" },
    });
    fireEvent.click(screen.getByText("Send decline"));
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith({
        decisionId: "b1",
        accept: false,
        note: "It serves the reporting bet",
      }),
    );
  });
});
