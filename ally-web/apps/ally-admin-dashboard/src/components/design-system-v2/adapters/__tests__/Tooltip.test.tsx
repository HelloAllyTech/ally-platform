import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Tooltip } from "../Controls";

describe("Tooltip adapter", () => {
  it("draws the design-system tooltip on hover", async () => {
    render(
      <Tooltip label="Hint" align="top">
        <button type="button">Go</button>
      </Tooltip>,
    );
    expect(document.querySelector(".cds--popover-container")).toBeNull();
    await userEvent.hover(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findAllByText("Hint")).length).toBeGreaterThan(0);
  });

  it("a disabled control keeps the old tooltip", () => {
    render(
      <Tooltip label="Hint">
        <button type="button" disabled>
          Go
        </button>
      </Tooltip>,
    );
    expect(document.querySelector(".cds--popover-container")).not.toBeNull();
  });
});
