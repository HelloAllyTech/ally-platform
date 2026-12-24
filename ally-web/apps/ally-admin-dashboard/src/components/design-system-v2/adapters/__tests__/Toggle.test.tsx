import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Toggle } from "../Controls";

describe("Toggle adapter", () => {
  it("draws the design-system switch and reports the new value", () => {
    const onToggle = vi.fn();
    render(<Toggle id="t" labelText="Enabled" toggled={false} onToggle={onToggle} />);
    expect(document.querySelector(".cds--toggle")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it("a toggle with a prop the library lacks keeps the old one", () => {
    render(<Toggle id="t" labelText="Enabled" hideLabel toggled onToggle={() => undefined} />);
    expect(document.querySelector(".cds--toggle")).not.toBeNull();
  });
});
