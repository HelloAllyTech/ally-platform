import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { generatorApi } from "./generatorMock";

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));

const { useProposalCards, proposalText } = await import("../needs-you/ProposalCards");

/** The cards as Decisions shows them: the first one, with what was just done above it. */
const ProposalCards: React.FC = () => {
  const { cards, notes } = useProposalCards();
  return (
    <>
      {notes.map(n => (
        <p key={n} role="status">
          {n}
        </p>
      ))}
      {cards[0]?.node(false)}
    </>
  );
};

const strategy = {
  id: "p1",
  kind: "strategy" as const,
  subject: "offline-mode",
  payload: { accepts: 3, sources: ["notes", "issue_reports"] },
  choices: ["make_bet", "not_strategy", "not_yet"] as const,
  since: "2026-12-18T03:30:00Z",
};

afterEach(() => {
  generatorApi.proposals.current = undefined;
  generatorApi.decideProposal.mockReset();
});

describe("Hub agent suggestions (piece 10)", () => {
  it("says each suggestion in words with the counts behind it", () => {
    expect(
      proposalText({
        ...strategy,
        kind: "source_weight",
        subject: "web",
        payload: { current: 1, proposed: 0.75, likedPct: 20, overallLikedPct: 50 },
        choices: ["apply", "dismiss"],
      }),
    ).toBe(
      "Count the web as 0.75 instead of 1 when ranking: ideas citing it were liked 20% of the time, against 50% overall.",
    );
    expect(proposalText({ ...strategy, choices: [...strategy.choices] })).toBe(
      "“Offline mode” has 3 accepted Opportunities from 2 kinds of evidence, outside every current bet.",
    );
  });

  it("shows nothing when nothing waits", () => {
    generatorApi.proposals.current = [];
    const { container } = render(<ProposalCards />);
    expect(container.textContent).toBe("");
  });

  it("Make it a bet says when the Strategy owner can't get the card", async () => {
    generatorApi.proposals.current = [{ ...strategy, choices: [...strategy.choices] }];
    generatorApi.decideProposal.mockReturnValue({ id: "p1", status: "made_bet", filed: false });
    render(<ProposalCards />);
    expect(screen.getByText("Could this be a strategy?")).toBeTruthy();
    fireEvent.click(screen.getByText("Make it a bet"));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(/tell them yourself/),
    );
    expect(generatorApi.decideProposal).toHaveBeenCalledWith({ id: "p1", choice: "make_bet" });
  });
});
