import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Tooltip } from "../Controls";

const toggle = vi.hoisted(() => ({ v2: false }));
vi.mock("@hooks/useDesignSystemV2", () => ({ useDesignSystemV2: () => toggle.v2 }));

describe("Tooltip adapter", () => {
  it("toggle off: draws the old Carbon tooltip", () => {
    toggle.v2 = false;
    render(
      <Tooltip label="Hint" align="top">
        <button type="button">Go</button>
      </Tooltip>,
    );
    expect(document.querySelector(".cds--popover-container")).not.toBeNull();
  });

  it("toggle on: draws the design-system tooltip on hover", async () => {
    toggle.v2 = true;
    render(
      <Tooltip label="Hint" align="top">
        <button type="button">Go</button>
      </Tooltip>,
    );
    expect(document.querySelector(".cds--popover-container")).toBeNull();
    await userEvent.hover(screen.getByRole("button", { name: "Go" }));
    expect((await screen.findAllByText("Hint")).length).toBeGreaterThan(0);
  });

  it("toggle on: a disabled control keeps the old tooltip", () => {
    toggle.v2 = true;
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
