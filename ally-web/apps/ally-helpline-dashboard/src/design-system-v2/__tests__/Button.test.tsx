import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../adapters/Button";

vi.mock("@ally-ui-mono/ui-shared", () => ({
  Button: ({ children }: { children: React.ReactNode }) => (
    <button data-testid="old">{children}</button>
  ),
}));

describe("helpline Button adapter", () => {
  it("draws the library button", () => {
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
    render(<Button className="w-full">Wide</Button>);
    expect(screen.getByTestId("old")).toBeTruthy();
  });
});
