import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubBet } from "@api/productHubShelf";

import { agentItem, directBetFixture, onePageFixture, shelfFixture } from "./shelfFixture";

vi.mock("@api/productHubShelf", async () => (await import("./shelfMock")).module());
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());

const { Shelf } = await import("../shelf/Shelf");
const { OnePageRead } = await import("../shelf/PrdPage");
const { PrdEdit } = await import("../shelf/PrdEdit");
const { ChangedParts } = await import("../shelf/ChangedParts");

const uncounted = { from: null, to: null, collect: "Tick each bed for two weeks." };
const shelf = (items: unknown[]) =>
  render(
    <MemoryRouter>
      <Shelf shelf={shelfFixture({ places: 10, items: items as never })} />
    </MemoryRouter>,
  );
const pageOf = (bet: HubBet) => onePageFixture({ bet });

beforeEach(() => vi.clearAllMocks());

/** 12-30: a PRD is judged on the number its own work moves, and only names the company metric. */
describe("a bet on the number its own work moves", () => {
  it("is what the card shows, with the company metric only as what it should help", () => {
    shelf([agentItem(1, { bet: directBetFixture() })]);
    const card = screen.getByTestId("hub-shelf-card").textContent;
    expect(card).toContain("beds that nobody waters in a week should go down");
    expect(card).toContain(
      "ResultBeds that nobody waters in a week: 6 beds → 2 beds by 31 Mar 2027",
    );
    expect(card).toContain("Should helpBeds watered on time");
    expect(card).not.toContain("40%");
  });

  it("reads on the page, and says how it is counted while nobody has", () => {
    const read = (bet: HubBet) => {
      const { unmount } = render(<OnePageRead page={pageOf(bet)} mini={null} />);
      const text = screen.getByTestId("hub-prd-bet").textContent;
      unmount();
      return text;
    };
    const counted = read(directBetFixture());
    expect(counted).toContain("should go from 6 beds to 2 beds by 31 Mar 2027");
    expect(counted).toContain("Measured6 bedsShould get to2 beds");
    expect(counted).toContain("Should helpBeds watered on time (40%, 4 Jan 2027)");
    const first = read(directBetFixture(uncounted));
    expect(first).toContain("MeasuredNot measured yet");
    expect(first).toContain("Tick each bed for two weeks.");
  });

  it("is what an edit changes", () => {
    const onSave = vi.fn(async () => undefined);
    render(
      <PrdEdit
        title="T"
        page={pageOf(directBetFixture())}
        mini={null}
        saving={false}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    const field = screen.getByLabelText(/beds that nobody waters in a week/);
    expect((field as HTMLInputElement).value).toBe("2");
    fireEvent.change(field, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSave).toHaveBeenCalledWith({ bet: { to: 1 } });
  });

  it("is the goal a change to the bet lists", () => {
    const side = (to: number) => ({ ...onePageFixture(), bet: directBetFixture({ to }) });
    const at = (to: number) => ({ ...side(to), effort: "small" as const });
    render(<ChangedParts changed={["goal"]} before={at(2)} after={at(3)} />);
    expect(screen.getByTestId("hub-bet-changes").textContent).toBe(
      "GoalWas: 2 beds by 31 Mar 2027Now: 3 beds by 31 Mar 2027",
    );
  });
});

describe("what needs work", () => {
  it("stands apart from the ready ones, and says how many questions are open", () => {
    shelf([
      agentItem(1, { ready: true, openQuestions: 0 }),
      agentItem(2, { ready: false, openQuestions: 2 }),
    ]);
    const weak = screen.getByTestId("hub-shelf-needs-work");
    expect(within(weak).getAllByTestId("hub-shelf-card")).toHaveLength(1);
    expect(weak.textContent).toContain("Watering list 2");
    expect(weak.textContent).toContain("2 wait for an answer");
    expect(screen.getByTestId("hub-shelf").textContent).toContain("Up to 10 wait here.");
  });

  it("is not shown when all are ready, or ally-be is older and does not say", () => {
    shelf([agentItem(1), agentItem(2, { ready: true })]);
    expect(screen.queryByTestId("hub-shelf-needs-work")).toBeNull();
  });
});
