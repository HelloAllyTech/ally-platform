import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The product owner's "outside the strategy bets" card in Needs you, as the shared card. */
const api = vi.hoisted(() => ({ decide: vi.fn() }));

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Me", initials: "M", userId: 3 }),
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubBetDecisions", () => ({
  useDecideHubBetMutation: () => [api.decide, { isLoading: false }],
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({ data: undefined }),
  useAnswerHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useReadHubUpdatesMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSendBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("../needs-you/DecisionView", () => ({ DecisionView: () => null }));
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
    // Revamp R3: a decision is answered on its own, under the "1 of N" bar.
    <MemoryRouter initialEntries={["/product-hub/needs-you?d=b1"]}>
      <NeedsOverview data={data as never} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.decide.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("Outside the strategy bets", () => {
  it("asks a direct question with the owner's reason; nothing is recommended", () => {
    renderIt();
    const card = screen.getByTestId("bet-decision");
    expect(within(card).getByTestId("decision-kind").textContent).toBe("Decision");
    expect(
      screen.getByText(
        '"Quiz scores for funder reports" doesn\'t name a strategy bet. Accept it as worth doing outside the bets?',
      ),
    ).toBeTruthy();
    expect(card.textContent).toMatch(/Funders ask for it every quarter/);
    expect(within(card).queryByText("Recommended")).toBeNull();
    expect(screen.getByTestId("needs-bar").textContent).toContain("Decision 1 of 1");
    // Nothing picked, so Confirm waits for a choice.
    expect(
      (within(card).getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("Accept folds to an answered line with Undo, and sends after the moment passes", async () => {
    const { unmount } = renderIt();
    fireEvent.click(screen.getByRole("radio", { name: /Accept: worth doing outside the bets/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(screen.getByTestId("decision-answered").textContent).toMatch(/Accept/);
    expect(api.decide).not.toHaveBeenCalled();
    // Leaving the page sends what was waiting.
    unmount();
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith({ decisionId: "b1", accept: true, note: undefined }),
    );
  });

  it("Undo brings the card back and sends nothing", () => {
    const { unmount } = renderIt();
    fireEvent.click(screen.getByRole("radio", { name: /Accept/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.queryByTestId("decision-answered")).toBeNull();
    // Back as the card in front, where it waits again.
    expect(screen.getByTestId("needs-head").textContent).toMatch(
      /Accept it as worth doing outside the bets/,
    );
    unmount();
    expect(api.decide).not.toHaveBeenCalled();
  });

  it("Decline sends the box as its note", async () => {
    const { unmount } = renderIt();
    fireEvent.click(screen.getByRole("radio", { name: /Decline: it should name a bet/ }));
    fireEvent.change(
      screen.getByLabelText("Why (optional): which bet it might serve, or what's missing"),
      { target: { value: "It serves the reporting bet" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    unmount();
    await waitFor(() =>
      expect(api.decide).toHaveBeenCalledWith({
        decisionId: "b1",
        accept: false,
        note: "It serves the reporting bet",
      }),
    );
  });
});
