import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BugReportForm } from "../components/BugReportForm";

describe("BugReportForm-visual", () => {
  it("renders the modal footer correctly", () => {
    render(
      <BugReportForm
        open
        onClose={() => {}}
        onSubmit={() => Promise.resolve()}
        onSuccess={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send report" })).toBeDisabled();
  });
});
