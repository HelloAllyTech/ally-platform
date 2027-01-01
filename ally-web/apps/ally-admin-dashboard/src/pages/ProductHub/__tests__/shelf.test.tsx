import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ownerApi } from "./ownerDecisionsMock";
import { agentItem, betFixture, metricFixture, personItem, shelfFixture } from "./shelfFixture";

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({ data: { items: [], updates: [], unread: 0 } }),
  useGetHubNeedsYouCountQuery: () => ({ data: { cards: 1 } }),
}));
vi.mock("../useHubSignedIn", () => ({ useHubSignedIn: () => ({ userId: 1 }) }));

const { useDecisionsTotal } = await import("../needs-you/useDecisionsTotal");
const { PrdsPage } = await import("../needs-you/PrdsPage");
const { plainReason, betSentence, withUnit } = await import("../shelf/prdWords");

const open = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/needs-you/prds"]}>
      <PrdsPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  ownerApi.shelf.current = { on: false };
  ownerApi.shelfError.current = undefined;
});

describe("the shelf", () => {
  it("shows yeses and pay-offs as two numbers, once something was decided (12-30)", () => {
    const record = { approved: 4, decided: 9, judged: 0, paidOff: 0, cantTell: 0 };
    const show = (r: object | null) => {
      ownerApi.shelf.current = shelfFixture({ record: r } as never);
      const { unmount } = open();
      const text = screen.queryByTestId("hub-shelf-record")?.textContent ?? null;
      unmount();
      return text;
    };
    expect(show(null)).toBeNull();
    expect(show({ ...record, decided: 0 })).toBeNull();
    expect(show(record)).toBe("Approved4 of 9Paid off after releaseNo results yet");
    expect(show({ ...record, judged: 3, paidOff: 1, cantTell: 2 })).toContain(
      "1 of 3Can't tell for 2",
    );
  });

  it("has the PRDs one card at a time while there is no metric, or no shelf in ally-be", () => {
    ownerApi.mine.current = { owner: [], assigned: [] };
    const { unmount } = open();
    expect(screen.queryByTestId("hub-shelf")).toBeNull();
    expect(screen.getByTestId("hub-prds-empty").textContent).toContain("No PRD is waiting");
    unmount();
    ownerApi.shelfError.current = { status: 404 };
    ownerApi.mine.current = {
      owner: [
        {
          id: "o1",
          origin: "agent",
          generatedDraftId: "d1",
          title: "Watering list 1",
          since: "2027-01-05T06:00:00Z",
        },
      ],
      assigned: [],
    };
    open();
    expect(screen.queryByTestId("hub-prds-empty")).toBeNull();
    expect(screen.getByTestId("hub-decide-here")).toBeTruthy();
    expect(screen.getAllByText("Watering list 1").length).toBeGreaterThan(0);
  });

  it("a card says the bet, the move, the effort, the check and since when", () => {
    ownerApi.shelf.current = shelfFixture({ items: [agentItem(1)] });
    open();
    const card = screen.getByTestId("hub-shelf-card");
    const says = within(card);
    expect(card.textContent).toContain(
      "If we build a morning watering list for garden volunteers, “Beds watered on time” should go up, because volunteers say they forget which bed is theirs.",
    );
    expect(says.getByText("Beds watered on time: 40% → 60% by 31 Mar 2027")).toBeTruthy();
    expect(says.getByText("Small: days")).toBeTruthy();
    expect(says.getByText("A/B test")).toBeTruthy();
    expect(says.getByRole("link").getAttribute("href")).toContain("/needs-you/drafts/d1");
  });

  it("says a metric nobody has measured instead of a number", () => {
    ownerApi.shelf.current = shelfFixture({
      items: [
        agentItem(1, {
          bet: betFixture({ from: null, to: null }),
          metric: metricFixture({ value: null }),
        }),
      ],
    });
    open();
    expect(screen.getByText(/not measured yet, should go up by 31 Mar 2027/)).toBeTruthy();
  });

  it("a person's PRD is among them; someone who can't decide gets no link to a 404", () => {
    ownerApi.shelf.current = shelfFixture({ items: [personItem] });
    const { unmount } = open();
    expect(screen.getByText("From Ravi")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Read and decide: Lend tools/ })).toBeTruthy();
    unmount();
    ownerApi.shelf.current = shelfFixture({ items: [agentItem(1), personItem], canDecide: false });
    open();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Read: Watering list 1" })).toBeTruthy();
  });

  it.each([
    ["full", "All of today's PRDs are here. More are written as you decide."],
    ["writing", "More PRDs are being written now. They appear here in a few minutes."],
    ["soon", "More PRDs will be here in a few minutes."],
    ["looking", "The agent is looking for more problems worth solving."],
    ["day_done", "The agent has written all it can today. It carries on tomorrow."],
    ["budget_spent", "This month's budget is spent, so no more PRDs are written until next month."],
    ["off", "The agent is off, so no new PRDs are coming."],
  ] as const)("says what happens next: %s", (next, line) => {
    ownerApi.shelf.current = shelfFixture({ items: [], next });
    open();
    expect(screen.getByText("No PRD is waiting for a decision.")).toBeTruthy();
    expect(screen.getByTestId("hub-shelf-next").textContent).toBe(line);
  });

  it("shows what the critic doubts on the card, so it is weighed and not hidden", () => {
    ownerApi.shelf.current = shelfFixture({
      items: [agentItem(1, { doubt: "The jump to 60% is a guess." }), agentItem(2)],
    });
    open();
    expect(screen.getAllByText("Weakest point")).toHaveLength(1);
    expect(screen.getByText("The jump to 60% is a guess.")).toBeTruthy();
  });

  it("writes more when the product owner asks, and only when more can be written", async () => {
    ownerApi.shelf.current = shelfFixture({ next: "full" });
    const { unmount } = open();
    fireEvent.click(screen.getByRole("button", { name: "Write 5 more" }));
    await waitFor(() => expect(ownerApi.more).toHaveBeenCalledTimes(1));
    unmount();
    for (const over of [
      { next: "full", canDecide: false },
      { next: "budget_spent" },
      { next: "off" },
      { next: "day_done" },
    ] as const) {
      ownerApi.shelf.current = shelfFixture(over);
      const shown = open();
      expect(screen.queryByRole("button", { name: "Write 5 more" })).toBeNull();
      shown.unmount();
    }
  });

  it("lists what was sent back and then failed, with the comment and a plain reason", () => {
    ownerApi.shelf.current = shelfFixture({
      fellOut: [
        {
          id: "x",
          title: "Rain barrels",
          reason: "reviewer said no to not_duplicate: the barrels are already there",
          comment: "Make it smaller",
          at: "2027-01-06T06:00:00Z",
        },
      ],
    });
    open();
    const box = within(screen.getByTestId("hub-shelf-fell-out"));
    expect(box.getByText("The barrels are already there")).toBeTruthy();
    expect(box.getByText("Make it smaller")).toBeTruthy();
    expect(box.queryByRole("link")).toBeNull();
  });

  it("words one that waits for an answer as waiting, not as failed", () => {
    ownerApi.shelf.current = shelfFixture({
      fellOut: [
        {
          id: "y",
          title: "Seed swap",
          reason: null,
          comment: "Ask who runs it",
          at: "2027-01-06T06:00:00Z",
          waiting: true,
        },
      ],
    });
    open();
    const box = screen.getByTestId("hub-shelf-sent-back-waiting");
    expect(box.textContent).toContain("Sent back, waiting for an answer");
    expect(box.textContent).toContain("Ask who runs it");
    expect(box.textContent).not.toMatch(/fail|checks/i);
    expect(screen.queryByTestId("hub-shelf-fell-out")).toBeNull();
  });

  it("says when it didn't load, not that nothing waits", () => {
    ownerApi.shelfError.current = { status: 500 };
    open();
    expect(screen.getByRole("alert").textContent).toContain("The PRDs didn't load.");
    expect(screen.queryByTestId("hub-prds-empty")).toBeNull();
  });

  it("writes units, sentences and reasons plainly", () => {
    expect(withUnit(1200, "minutes")).toBe("1,200 minutes");
    expect(withUnit(3, "")).toBe("3");
    expect(withUnit(1, "organisations")).toBe("1 organisation");
    expect(withUnit(1, "out of 5")).toBe("1 out of 5");
    expect(betSentence(betFixture(), metricFixture())).toContain(
      "should go from 40% to 60% by 31 Mar 2027",
    );
    expect(plainReason("reviewer said no to not_duplicate")).toBeNull();
    expect(plainReason(null)).toBeNull();
  });

  it("counts what is on it once, for whoever decides, and leaves the old cards out", () => {
    const Total = () => <output>{useDecisionsTotal(0)}</output>;
    const count = () => {
      const { container, unmount } = render(<Total />);
      const said = container.textContent;
      unmount();
      return said;
    };
    const old = {
      id: "o1",
      origin: "agent",
      generatedDraftId: "d1",
      title: "Watering list 1",
      since: "2027-01-05T06:00:00Z",
    };
    ownerApi.mine.current = { owner: [old], assigned: [] };
    expect(count()).toBe("2");
    ownerApi.shelf.current = shelfFixture();
    expect(count()).toBe("3");
    ownerApi.shelf.current = shelfFixture({ canDecide: false });
    expect(count()).toBe("1");
    ownerApi.mine.current = { owner: [], assigned: [] };
  });
});
