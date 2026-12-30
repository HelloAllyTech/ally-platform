import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BugReportForm } from "../components/BugReportForm";

// Repro for: Report a problem modal doesn’t set primary focus; legacy defaults
// to focusing the close icon and shows its tooltip immediately.
// Expected behaviour: the description textbox should receive initial focus.

describe("BugReportForm - primary focus", () => {
  it("places initial focus on the description textbox when opened (not the close button)", () => {
    render(<BugReportForm open onClose={vi.fn()} onSubmit={vi.fn()} onSuccess={vi.fn()} />);

    const description = screen.getByLabelText(/what were you trying to do/i);
    const closeButton = screen.getByRole("button", { name: /close/i });

    // Correct behaviour after fix: textarea has focus and the close button does not.
    expect(description).toHaveFocus();
    expect(closeButton).not.toHaveFocus();
  });
});
