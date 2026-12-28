import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { IntegrityBadge, IntegrityPanel } from "../integrity";

describe("integrity flag", () => {
  it("shows a dash until a session is reviewed", () => {
    render(<IntegrityBadge flag={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("shows the flag, its reason and the quoted line", () => {
    render(
      <IntegrityPanel
        review={{
          flag: "ai_likely",
          status: "done",
          reason: "The line offers to help with the reply.",
          evidence: [{ line: 4, text: "What would you like me to say?" }],
          updatedAt: "2026-12-22T00:00:00Z",
        }}
      />,
    );
    expect(screen.getByText("AI use likely")).toBeInTheDocument();
    expect(screen.getByText("The line offers to help with the reply.")).toBeInTheDocument();
    expect(screen.getByText(/What would you like me to say\?/)).toBeInTheDocument();
  });

  it("never claims no AI was used", () => {
    render(
      <IntegrityPanel
        review={{ flag: "no_signs", status: "done", reason: null, evidence: [], updatedAt: "" }}
      />,
    );
    expect(screen.getByText("No signs found")).toBeInTheDocument();
    expect(screen.getByText(/does not prove there was none/)).toBeInTheDocument();
  });
});
