import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BuilderBudgetState } from "@types";

// @constants reads off the @components barrel at module-eval time (see the
// BugHunter tests), so the barrel is stubbed rather than loaded for real.
vi.mock("@components", () => ({ cellTypes: {} }));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  Button: ({ children, onClick, disabled }: any) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  ComposedModal: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  ModalBody: ({ children }: any) => <div>{children}</div>,
  NumberInput: ({ label, value, onChange }: any) => (
    <input
      aria-label={label}
      value={value}
      onChange={event => onChange(undefined, { value: event.target.value })}
    />
  ),
}));

const success = vi.fn();
const error = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: (m: string) => success(m), error: (m: string) => error(m) },
}));

const raiseBudget = vi.fn();
vi.mock("@api", () => ({
  useRaiseBuilderSessionBudgetMutation: () => [raiseBudget, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { RaiseBudgetDialog, suggestNewCeiling } from "../RaiseBudgetDialog";

const overBudget: BuilderBudgetState = {
  budgetUsd: 15,
  spentUsd: 16.7668,
  remainingUsd: 0,
  exceeded: true,
};

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  sessionId: "session-1",
  budget: overBudget,
};

describe("suggestNewCeiling", () => {
  // The failure this guards: seeding from the old ceiling on a session that
  // has overspent hands back the exact figure that just stopped the build, and
  // the server refuses it.
  it("clears the spend, never the ceiling that was just exceeded", () => {
    expect(suggestNewCeiling(16.7668, 15)).toBeGreaterThan(16.7668);
    expect(suggestNewCeiling(16.7668, 15)).toBe(30);
  });

  it("still suggests something on a session with no ceiling and no spend", () => {
    expect(suggestNewCeiling(0, null)).toBe(10);
  });
});

describe("RaiseBudgetDialog", () => {
  beforeEach(() => {
    raiseBudget.mockReset();
    raiseBudget.mockReturnValue({ unwrap: () => Promise.resolve(overBudget) });
    success.mockClear();
    error.mockClear();
  });

  it("shows the spend and the ceiling that stopped it", () => {
    render(<RaiseBudgetDialog {...baseProps} />);

    expect(screen.getByText("$16.77")).toBeInTheDocument();
    expect(screen.getByText("$15.00")).toBeInTheDocument();
  });

  it("submits the new ceiling and says it was raised", async () => {
    render(<RaiseBudgetDialog {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Raise budget" }));

    await vi.waitFor(() => {
      expect(raiseBudget).toHaveBeenCalledWith({ id: "session-1", budgetUsd: 30 });
      expect(success).toHaveBeenCalledWith("Budget raised.");
    });
  });

  it("does not submit a zero-budget removal when the field is cleared", async () => {
    render(<RaiseBudgetDialog {...baseProps} />);

    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole("button", { name: "Raise budget" }));

    await new Promise(resolve => setTimeout(resolve, 0));
    expect(raiseBudget).not.toHaveBeenCalled();
  });

  it("surfaces the server's own refusal, which names the figure it wanted", async () => {
    raiseBudget.mockReturnValue({
      unwrap: () => Promise.reject({ data: { message: "This session has already spent $16.77…" } }),
    });
    render(<RaiseBudgetDialog {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Raise budget" }));

    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith("This session has already spent $16.77…"),
    );
  });
});
