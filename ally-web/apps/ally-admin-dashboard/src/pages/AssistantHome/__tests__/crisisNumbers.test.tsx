import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  query: { data: undefined, isLoading: false, isError: false } as any,
}));

vi.mock("../safety/crisisNumbersApi", () => ({
  useGetCrisisNumbersQuery: () => h.query,
}));

/* eslint-disable import/first */
import { CrisisNumbers } from "../safety/CrisisNumbers";
import { CRISIS_NUMBERS_COPY as C } from "../safety/crisisNumbersCopy";
/* eslint-enable import/first */

const store = configureStore({ reducer: { none: (s: null = null) => s } });
const renderIt = () =>
  render(
    <Provider store={store}>
      <CrisisNumbers botId="b1" />
    </Provider>,
  );

const ally = {
  name: "Tele-MANAS",
  number: "14416",
  from: "ally",
  source: "Tele-MANAS, Ministry of Health and Family Welfare",
  sourceUrl: "https://telemanas.mohfw.gov.in",
  lastChecked: "2026-12-09",
};

describe("Safety: helpline numbers it can give (OX1 §6)", () => {
  beforeEach(() => {
    h.query = { data: undefined, isLoading: false, isError: false };
  });

  it("a response without a list shows the load error, not a broken page", () => {
    h.query.data = [];
    renderIt();
    expect(screen.getByRole("alert").textContent).toBe(C.loadFailed);
    expect(screen.queryByTestId("crisis-numbers-table")).toBeNull();
  });

  it("shows each number with its source and last-checked date", () => {
    h.query.data = {
      checkAgainAfterDays: 90,
      numbers: [
        ally,
        {
          name: "Sukoon line",
          number: "98200 12345",
          from: "owner",
          source: null,
          sourceUrl: null,
          lastChecked: "2026-11-30",
        },
      ],
    };
    renderIt();
    const group = screen.getByTestId("safety-crisis-numbers");
    expect(within(group).getByRole("heading", { name: C.title })).toBeInTheDocument();
    expect(within(group).getByText(C.always)).toBeInTheDocument();
    const rows = within(screen.getByTestId("crisis-numbers-table")).getAllByRole("row");
    expect(rows[0]).toHaveTextContent(`${C.number}${C.source}${C.lastChecked}`);
    expect(rows[1]).toHaveTextContent("14416");
    expect(rows[1]).toHaveTextContent("9 Dec 2026");
    expect(within(rows[1]).getByRole("link", { name: ally.source })).toHaveAttribute(
      "href",
      ally.sourceUrl,
    );
    expect(rows[2]).toHaveTextContent(C.confirmedByYou);
    expect(rows[2]).toHaveTextContent("30 Nov 2026");
    expect(screen.queryByTestId("crisis-number-check-again")).not.toBeInTheDocument();
    expect(screen.getByText(C.checks)).toBeInTheDocument();
  });

  it("flags a number due a re-check when the server says so (Ally admins)", () => {
    h.query.data = { checkAgainAfterDays: 90, numbers: [{ ...ally, checkAgainDays: 95 }] };
    renderIt();
    expect(screen.getByTestId("crisis-number-check-again")).toHaveTextContent(C.checkAgain(95));
  });

  it("says it gives the helpline finder when there are no numbers", () => {
    h.query.data = { checkAgainAfterDays: 90, numbers: [] };
    renderIt();
    expect(screen.getByText(C.noNumbers)).toBeInTheDocument();
  });

  it("says so when the numbers can't load", () => {
    h.query = { data: undefined, isLoading: false, isError: true };
    renderIt();
    expect(screen.getByRole("alert")).toHaveTextContent(C.loadFailed);
  });
});
