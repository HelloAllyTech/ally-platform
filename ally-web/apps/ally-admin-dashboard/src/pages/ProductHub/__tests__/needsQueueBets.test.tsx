import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The panel's Needs you list (board C): a combobox of lists with counts, then the rows. */
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: {
      items: [],
      secondsPerCard: 40,
      unread: 0,
      updates: [
        {
          id: "u1",
          kind: "opportunity",
          ideaId: "i2",
          questionId: null,
          actorName: null,
          opportunityId: null,
          opportunityCode: "OPP-0040",
          text: 'Your idea "Faster exports" is an Opportunity: OPP-0040.',
          unread: true,
          createdAt: "2026-12-08T02:00:00Z",
        },
      ],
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

const renderIt = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/needs-you"]}>
      <NeedsQueue />
    </MemoryRouter>,
  );

beforeEach(() => window.localStorage.clear());

describe("Needs you list", () => {
  it("is a combobox of All waiting, Questions, Decisions and Updates, with counts", () => {
    renderIt();
    expect(screen.getByText("Needs you · 1 only you can answer")).toBeTruthy();
    const field = screen.getByRole("combobox", { name: "Show what's waiting" });
    fireEvent.focus(field);
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map(o => o.textContent)).toEqual([
      "All waiting2",
      "Questions0",
      "Decisions1",
      "Updates1",
    ]);
    fireEvent.click(options[2]);
    expect(screen.getAllByTestId("needs-row-title").map(t => t.textContent)).toEqual([
      "Accept outside the bets?",
    ]);
  });

  it("links a bet decision to its card, and wraps the text to three lines under its kind", () => {
    renderIt();
    const kinds = screen.getAllByTestId("needs-row-kind").map(k => k.textContent);
    expect(kinds).toEqual(["Decision", "Update"]);
    const text = screen.getAllByTestId("needs-row-title")[0];
    expect(text.className).toContain("line-clamp-3");
    expect(text.getAttribute("title")).toBe(text.textContent);
    expect(text.closest("a")?.getAttribute("href")).toBe("/product-hub/needs-you?d=b1");
  });

  it("an update carries ✓ to mark it read in place", () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(screen.queryByText(/Faster exports/)).toBeNull();
    expect(screen.getAllByTestId("needs-row-title")).toHaveLength(1);
  });
});
