import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubIdeaPage, HubPageCheck } from "@api/productHubShelf";

import { ownerApi } from "./ownerDecisionsMock";
import { betFixture, metricFixture, onePageFixture, shelfFixture } from "./shelfFixture";

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);

const { IdeaPaper, OwnerDecisionNext } = await import("../home/OwnerDecision");
const { Shelf } = await import("../shelf/Shelf");

const checks = (over: Partial<Record<HubPageCheck["key"], HubPageCheck["answer"]>> = {}) =>
  (["believable", "objection_answered", "not_built", "checkable"] as const).map(key => ({
    key,
    answer: over[key] ?? ("yes" as const),
    evidence: `Words on ${key}.`,
  }));

const show = (page: Partial<HubIdeaPage>, more: object = {}) => {
  ownerApi.decision.current = {
    ideaId: "i1",
    latest: null,
    rounds: [],
    canSend: !!page.passed,
    canSendAgain: false,
    parts: [],
    owners: [{ userId: 1, name: "Asha" }],
    page: {
      state: "ready",
      id: "p1",
      onePage: onePageFixture(),
      miniPrd: { userStories: ["See my beds"], existing: [], notIncluded: [] },
      passed: false,
      fault: null,
      against: null,
      checks: checks(),
      metrics: [metricFixture(), metricFixture({ id: "m2", name: "Tools returned", value: 10 })],
      ...page,
    },
    ...more,
  };
  return render(
    <MemoryRouter>
      <OwnerDecisionNext ideaId="i1" mine />
    </MemoryRouter>,
  );
};
const button = (name: string) => screen.queryByRole("button", { name });

beforeEach(() => {
  ownerApi.checkPage.mockReset();
  ownerApi.sendAgain.mockReset();
});

describe("a person's own PRD on one page (12-29)", () => {
  it("says it is being written, and offers nothing until it is", () => {
    show({ state: "working", onePage: null, checks: [] });
    expect(screen.getByTestId("my-page-working").textContent).toMatch(/about a minute/);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("can be submitted once every check passed, with what could still be better in sight", async () => {
    show({ passed: true, checks: checks({ checkable: "fix" }) });
    expect(within(screen.getByTestId("my-page-check-checkable")).getByText(/could be better/));
    expect(screen.getByText(/If we build a morning watering list/)).toBeTruthy();
    fireEvent.click(button("Submit")!);
    await waitFor(() => expect(ownerApi.sendAgain).toHaveBeenCalledWith("i1"));
  });

  it("has no Submit while a check fails, and says which and why", () => {
    show({ checks: checks({ believable: "fix" }) });
    expect(button("Submit")).toBeNull();
    const bad = within(screen.getByTestId("my-page-check-believable"));
    expect(bad.getByText("Needs fixing")).toBeTruthy();
    expect(bad.getByText("Words on believable.")).toBeTruthy();
  });

  it("shows what code refused, or the statement it goes against", () => {
    const { unmount } = show({ fault: "The bet needs a date in the next year.", checks: [] });
    expect(screen.getByText("The bet needs a date in the next year.")).toBeTruthy();
    unmount();
    show({ against: "We don't sell plants." });
    expect(screen.getByText(/We don't sell plants/)).toBeTruthy();
    expect(button("Submit")).toBeNull();
  });

  it("sends only what its writer changed, to be checked again", async () => {
    show({});
    fireEvent.click(button("Edit")!);
    // Its title is the interview's, so it is not on the form.
    expect(screen.queryByLabelText("Title")).toBeNull();
    fireEvent.change(screen.getByLabelText(/“Beds watered on time” should get to/), {
      target: { value: "50" },
    });
    fireEvent.click(button("Save and check")!);
    await waitFor(() =>
      expect(ownerApi.checkPage).toHaveBeenCalledWith({ ideaId: "i1", edit: { bet: { to: 50 } } }),
    );
  });

  it("writes it again only after saying that changes are lost", async () => {
    show({});
    fireEvent.click(button("Write it again")!);
    expect(ownerApi.checkPage).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/changes you made here are lost/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Write it again" }));
    await waitFor(() =>
      expect(ownerApi.checkPage).toHaveBeenCalledWith({ ideaId: "i1", edit: undefined }),
    );
  });

  it("a check that didn't run is not a no: it can be tried again, never submitted", async () => {
    show({ state: "failed", checks: [] });
    expect(screen.getByText(/says nothing about your PRD/)).toBeTruthy();
    expect(button("Submit")).toBeNull();
    fireEvent.click(button("Try again")!);
    await waitFor(() =>
      expect(ownerApi.checkPage).toHaveBeenCalledWith({ ideaId: "i1", edit: {} }),
    );
  });

  it.each([
    ["no_budget", /budget is spent/],
    ["day_done", /Try again tomorrow/],
  ] as const)("says why nothing can be checked now: %s", (state, words) => {
    show({ state, onePage: null, checks: [] });
    expect(screen.getByText(words)).toBeTruthy();
  });

  it("beside a chat, the page stands in the PRD with the full PRD under it", () => {
    show({ passed: true }).unmount();
    render(
      <MemoryRouter>
        <OwnerDecisionNext ideaId="i1" mine beside />
        <IdeaPaper ideaId="i1" title="Watering" />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("my-page-beside").textContent).toMatch(/Read it beside this chat/);
    expect(screen.getAllByTestId("my-page")).toHaveLength(1);
    fireEvent.click(button("Read the full PRD")!);
    expect(button("Hide the full PRD")).toBeTruthy();
  });

  it("its card on the shelf says the bet, as the agent's does", () => {
    render(
      <MemoryRouter>
        <Shelf
          shelf={shelfFixture({
            items: [
              {
                kind: "person",
                decisionId: "d9",
                ideaId: "i9",
                title: "Lend tools",
                summary: "Old words",
                from: "Ravi",
                since: "2027-01-06T06:00:00Z",
                bet: betFixture(),
                metric: metricFixture(),
                effort: "small",
                check: "before_after",
              },
            ],
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("From Ravi")).toBeTruthy();
    expect(screen.getByText(/Beds watered on time: 40% → 60%/)).toBeTruthy();
    expect(screen.queryByText("Old words")).toBeNull();
  });
});
