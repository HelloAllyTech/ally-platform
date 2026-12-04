import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import type { CreditBudgetLine } from "@api";

import { LowBudgetNotice, lowBudgets } from "../LowBudgetBanner";

/** FX2 (Stop 3, answer 3): the creator is told on screen when an assistant's budget runs low. */
const line = (over: Partial<CreditBudgetLine>): CreditBudgetLine => ({
  chatbotId: "b1",
  name: "Sunrise",
  setAsideUsd: 10,
  spentUsd: 0,
  remainingUsd: 10,
  archived: false,
  ...over,
});

describe("low budget banner", () => {
  it("picks used-up and under-a-fifth budgets, used up first, and skips archived and unfunded ones", () => {
    const picked = lowBudgets([
      line({ chatbotId: "ok", remainingUsd: 5 }),
      line({ chatbotId: "low", remainingUsd: 1.5 }),
      line({ chatbotId: "edge", remainingUsd: 2 }),
      line({ chatbotId: "out", remainingUsd: 0, spentUsd: 10 }),
      line({ chatbotId: "gone", remainingUsd: 0, archived: true }),
      line({ chatbotId: "none", setAsideUsd: 0, remainingUsd: 0 }),
    ]);
    expect(picked.map(b => [b.chatbotId, b.state])).toEqual([
      ["out", "used_up"],
      ["low", "running_low"],
    ]);
  });

  it("names the assistant, what's left and the free balance, and links to its budget", () => {
    render(
      <MemoryRouter>
        <LowBudgetNotice
          budgets={lowBudgets([line({ remainingUsd: 1.25, spentUsd: 8.75 })])}
          freeUsd={42}
        />
      </MemoryRouter>,
    );
    const text = screen.getByTestId("low-budget-line").textContent ?? "";
    expect(text).toContain("Sunrise is running low: $1.25 left of $10.00");
    expect(text).toContain("$42.00");
    expect(screen.getByRole("link", { name: "Top it up" }).getAttribute("href")).toContain(
      "section=settings",
    );
  });

  it("says customers get a notice once it is used up, and to ask Ally when nothing is free", () => {
    render(
      <MemoryRouter>
        <LowBudgetNotice
          budgets={lowBudgets([line({ remainingUsd: 0, spentUsd: 10 })])}
          freeUsd={0}
        />
      </MemoryRouter>,
    );
    const text = screen.getByTestId("low-budget-line").textContent ?? "";
    expect(text).toContain("Sunrise has used its budget");
    expect(text).toContain("Ask Ally for more credits");
  });

  it("draws nothing when every budget is fine", () => {
    const { container } = render(
      <MemoryRouter>
        <LowBudgetNotice budgets={lowBudgets([line({})])} freeUsd={5} />
      </MemoryRouter>,
    );
    expect(container.textContent).toBe("");
  });
});
