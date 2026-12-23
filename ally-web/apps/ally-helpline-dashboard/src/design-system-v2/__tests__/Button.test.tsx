import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../adapters/Button";

const state = vi.hoisted(() => ({ on: false }));
vi.mock("../useDesignSystemV2", () => ({ useDesignSystemV2: () => state.on }));
vi.mock("@ally-ui-mono/ui-shared", () => ({
  Button: ({ children }: { children: React.ReactNode }) => (
    <button data-testid="old">{children}</button>
  ),
}));

describe("helpline Button adapter", () => {
  it("draws the old button while the new look is off", () => {
    state.on = false;
    render(<Button>Save</Button>);
    expect(screen.getByTestId("old")).toHaveTextContent("Save");
  });

  it("draws the library button when the new look is on", () => {
    state.on = true;
    render(
      <Button kind="primary" aria-label="Save it" data-testid="new">
        Save
      </Button>,
    );
    const b = screen.getByTestId("new");
    expect(b).toHaveAttribute("data-variant", "primary");
    expect(screen.queryByTestId("old")).toBeNull();
  });

  it("keeps the old button for icon or layout props the library cannot draw", () => {
    state.on = true;
    render(<Button className="w-full">Wide</Button>);
    expect(screen.getByTestId("old")).toBeTruthy();
  });

  it("is dark by default", async () => {
    const real =
      await vi.importActual<typeof import("../useDesignSystemV2")>("../useDesignSystemV2");
    expect(real.HELPLINE_DESIGN_SYSTEM_V2).toBe(false);
  });
});
