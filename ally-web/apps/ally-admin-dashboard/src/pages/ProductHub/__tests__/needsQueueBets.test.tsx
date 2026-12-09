import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

/** The left list counts and lists the product owner's "outside the bets" decisions. */
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: {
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
          reason: "Funders ask for it",
          createdAt: "2026-12-08T03:00:00Z",
        },
      ],
    },
  }),
  useReadHubUpdatesMutation: () => [vi.fn()],
}));

const { NeedsQueue } = await import("../needs-you/NeedsQueue");

describe("Needs you list", () => {
  it("counts a bet decision under All and Decisions, and lists it", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub/needs-you"]}>
        <NeedsQueue />
      </MemoryRouter>,
    );
    const tabs = screen.getAllByRole("button").map(b => b.textContent);
    expect(tabs).toEqual(["All 1", "Questions 0", "Decisions 1", "Updates 0"]);
    expect(
      screen.getByText(
        '"Quiz scores for funder reports" doesn\'t name a strategy bet. Accept it as worth doing outside the bets?',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Nothing is waiting on you/)).toBeNull();
  });
});
