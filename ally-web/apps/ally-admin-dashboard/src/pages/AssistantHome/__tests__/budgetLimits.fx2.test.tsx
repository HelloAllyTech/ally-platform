import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import "@constants";

const h = vi.hoisted(() => ({ result: {} as Record<string, unknown> }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotBudgetQuery: () => h.result,
  useSetChatbotBudgetMutation: () => [vi.fn(), { isLoading: false }],
  useTopUpChatbotBudgetMutation: () => [vi.fn(), { isLoading: false }],
  useSetChatbotSharingMutation: () => [vi.fn(), { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { BudgetLimits } from "../sections/BudgetLimits";

const props = { bot: { id: "b1" }, canEdit: true, canManage: true } as never;

/** FX2 D2/D4 (decided 3 Dec): only the creator sees dollars; other owners see a status. */
describe("Budget and sharing: who sees what (FX2 D2/D4)", () => {
  it("a co-owner sees Running low and who to ask, with no amounts", () => {
    h.result = {
      data: {
        readOnly: true,
        status: "running_low",
        creatorName: "Asha",
        askCreator: "Ask Asha to add more.",
      },
      isError: false,
    };
    const { container } = render(<BudgetLimits {...props} />);
    expect(screen.getByTestId("budget-status")).toHaveAttribute("data-status", "running_low");
    expect(screen.getByTestId("budget-status")).toHaveTextContent("Running low");
    expect(screen.getByTestId("budget-ask-creator")).toHaveTextContent("Ask Asha to add more.");
    expect(container.textContent).not.toMatch(/\$/);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // CR4: the co-owner's view is unchanged: no pool, cap or who-used-how-much.
    expect(screen.queryByTestId("budget-sharing")).not.toBeInTheDocument();
    expect(screen.queryByTestId("budget-used-by")).not.toBeInTheDocument();
  });

  it("an editor, responder or viewer sees no budget at all", () => {
    h.result = { data: undefined, isError: true, error: { status: 403 } };
    const { container } = render(<BudgetLimits {...props} />);
    expect(container).toBeEmptyDOMElement();
  });
});
