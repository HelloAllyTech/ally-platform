import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubBetView } from "@api/productHubRoadmap";
import type { HubShelfItem } from "@api/productHubShelf";

import { ownerApi } from "./ownerDecisionsMock";
import { betFixture, changeItem, metricFixture, shelfFixture } from "./shelfFixture";

const api = vi.hoisted(() => ({ change: vi.fn(), takeBack: vi.fn() }));
const ok = () => ({ unwrap: () => Promise.resolve({}) });
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubRoadmap", () => ({
  useChangeHubBetMutation: () => [api.change, { isLoading: false }],
  useTakeBackHubBetChangeMutation: () => [api.takeBack, { isLoading: false }],
}));
vi.mock("@api/productHubShelf", async () => {
  const { metricFixture: m } = await import("./shelfFixture");
  return {
    useGetHubMetricsQuery: () => ({
      data: {
        canEdit: false,
        metrics: [m(), m({ id: "m2", name: "Tools returned", value: 12, unit: "" })],
      },
    }),
  };
});

const { Shelf } = await import("../shelf/Shelf");
const { BetChange } = await import("../roadmap/BetChange");

const shelf = (canDecide = true) =>
  render(
    <MemoryRouter>
      <Shelf shelf={shelfFixture({ canDecide, items: [changeItem()] })} />
    </MemoryRouter>,
  );

const view = (over: Partial<HubBetView> = {}): HubBetView => ({
  bet: betFixture(),
  metric: metricFixture(),
  check: "before_after",
  state: "not_released",
  verdict: null,
  dueOn: null,
  before: null,
  after: null,
  why: "",
  effort: { size: "small", why: "One list." },
  mayChange: true,
  change: null,
  ...over,
});
const waiting = (status = "waiting") => {
  const { kind: _k, ...x } = changeItem() as Extract<HubShelfItem, { kind: "change" }>;
  return {
    ...x,
    status,
    askedByName: "Asha",
    askedAt: x.since,
    decidedByName: status === "waiting" ? null : "Ravi",
    decidedAt: status === "waiting" ? null : "2027-01-08T06:00:00Z",
    comment: status === "rejected" ? "Too big for now." : null,
  } as HubBetView["change"];
};
const card = (v: HubBetView, owner = false) =>
  render(<BetChange code="OPP-0012" view={v} owner={owner} />);
const button = (name: RegExp | string) => screen.getByRole("button", { name });
const type = (name: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  api.change.mockImplementation(ok);
  api.takeBack.mockImplementation(ok);
});

describe("a change to an approved PRD, on the shelf (12-30)", () => {
  it("shows only what changes, old then new, why, and who asked", () => {
    shelf();
    const el = screen.getByTestId("hub-shelf-change");
    const parts = within(el).getByTestId("hub-bet-changes").textContent;
    expect(parts).toBe(
      "GoalWas: 60% by 31 Mar 2027Now: 50% by 31 Mar 2027" +
        "Who it's forWas: garden volunteersNow: garden staff" +
        "SizeWas: Small: daysNow: Large: more than three weeks",
    );
    expect(el.textContent).toContain("Half the beds are watered by staff.");
    expect(el.textContent).toContain("Asha, ");
    expect(within(el).getByRole("link").getAttribute("href")).toContain("OPP-0012");
  });

  it("is approved in one press, or the old bet is kept with a comment", async () => {
    shelf();
    fireEvent.click(button(/^Approve the change/));
    await waitFor(() =>
      expect(ownerApi.decideChange).toHaveBeenCalledWith({
        id: "ch1",
        yes: true,
        comment: undefined,
      }),
    );
    fireEvent.click(button(/^Keep the old bet/));
    type("Comment (optional)", " Too big. ");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Keep the old bet" }),
    );
    await waitFor(() =>
      expect(ownerApi.decideChange).toHaveBeenLastCalledWith({
        id: "ch1",
        yes: false,
        comment: "Too big.",
      }),
    );
  });

  it("says why when it didn't go through", async () => {
    ownerApi.decideChange.mockReturnValueOnce({
      unwrap: () => Promise.reject({ data: { message: "It is no longer waiting for you." } }),
    });
    shelf();
    fireEvent.click(button(/^Approve the change/));
    expect(await screen.findByText("It is no longer waiting for you.")).toBeTruthy();
  });

  it("has no buttons for everyone else", () => {
    shelf(false);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/The product owner decides/)).toBeTruthy();
  });
});

describe("changing the bet on the PRD (12-30)", () => {
  it("sends only what changed, once there is a reason", async () => {
    card(view());
    fireEvent.click(button("Change the bet"));
    expect(button("Send for a decision")).toHaveProperty("disabled", true);
    type(/Beds watered on time/, "50");
    expect(button("Send for a decision")).toHaveProperty("disabled", true);
    type("Why it changes", "Fewer volunteers than we thought.");
    fireEvent.click(button("Send for a decision"));
    await waitFor(() =>
      expect(api.change).toHaveBeenCalledWith({
        code: "OPP-0012",
        change: { to: 50, why: "Fewer volunteers than we thought." },
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the form and says why when it is refused", async () => {
    api.change.mockReturnValueOnce({
      unwrap: () => Promise.reject({ data: { message: "It should go up from 40." } }),
    });
    card(view(), true);
    fireEvent.click(button("Change the bet"));
    type(/Beds watered on time/, "20");
    type("Why it changes", "Less is fine.");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Change the bet" }));
    expect(await screen.findByText("It should go up from 40.")).toBeTruthy();
    expect(screen.getByLabelText("Why it changes")).toHaveProperty("value", "Less is fine.");
  });

  it("asks for a new day when the bet's has passed", () => {
    card(view({ bet: betFixture({ by: "2020-01-31" }) }));
    fireEvent.click(button("Change the bet"));
    type(/Beds watered on time/, "50");
    type("Why it changes", "It took longer.");
    expect(screen.getByText("Pick a day from today on.")).toBeTruthy();
    expect(button("Send for a decision")).toHaveProperty("disabled", true);
  });

  it("shows a change that waits, and takes it back", async () => {
    card(view({ change: waiting() }));
    expect(screen.getByTestId("bet-change-waiting").textContent).toContain("Now: garden staff");
    fireEvent.click(button("Take it back"));
    await waitFor(() => expect(api.takeBack).toHaveBeenCalledWith("OPP-0012"));
  });

  it("says how the last one was decided, and offers nothing to a reader", () => {
    const { container } = card(view({ mayChange: false, change: waiting("rejected") }));
    expect(container.textContent).toContain("not approved by Ravi");
    expect(container.textContent).toContain("Too big for now.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows nothing with an older ally-be", () => {
    const { container } = card(
      view({ mayChange: undefined, change: undefined, effort: undefined }),
    );
    expect(container.textContent).toBe("");
  });
});
