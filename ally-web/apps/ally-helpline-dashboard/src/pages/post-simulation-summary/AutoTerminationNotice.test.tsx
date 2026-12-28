import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AutoTerminationNotice } from "./AutoTerminationNotice";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("AutoTerminationNotice (OPP-1051)", () => {
  it("says why when one of the roleplay's ending rules ended the call", () => {
    render(<AutoTerminationNotice endReason="AUTO_TERMINATED" outcome="CLIENT" />);
    expect(screen.getByTestId("auto-termination-notice").textContent).toContain(
      "postSim.autoTerminated.CLIENT",
    );
  });

  it("falls back to the general reason for an unknown outcome", () => {
    render(<AutoTerminationNotice endReason="AUTO_TERMINATED" outcome="SOMETHING_NEW" />);
    expect(screen.getByText("postSim.autoTerminated.RULE")).toBeTruthy();
  });

  it("shows nothing for a call that ended any other way", () => {
    const { container } = render(<AutoTerminationNotice endReason={null} outcome="GOAL" />);
    expect(container.innerHTML).toBe("");
  });
});
