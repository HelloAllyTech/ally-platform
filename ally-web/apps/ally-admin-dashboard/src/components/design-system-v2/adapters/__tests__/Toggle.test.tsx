import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Toggle } from "../Controls";

const toggle = vi.hoisted(() => ({ v2: false }));
vi.mock("@hooks/useDesignSystemV2", () => ({ useDesignSystemV2: () => toggle.v2 }));

describe("Toggle adapter", () => {
  it("toggle off: draws the old Carbon toggle", () => {
    toggle.v2 = false;
    render(<Toggle id="t" labelText="Enabled" toggled={false} onToggle={() => undefined} />);
    expect(screen.getByText("Enabled")).toBeInTheDocument();
    expect(document.querySelector(".cds--toggle")).not.toBeNull();
  });

  it("toggle on: draws the design-system switch and reports the new value", () => {
    toggle.v2 = true;
    const onToggle = vi.fn();
    render(<Toggle id="t" labelText="Enabled" toggled={false} onToggle={onToggle} />);
    expect(document.querySelector(".cds--toggle")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it("toggle on: a toggle with a prop the library lacks keeps the old one", () => {
    toggle.v2 = true;
    render(<Toggle id="t" labelText="Enabled" hideLabel toggled onToggle={() => undefined} />);
    expect(document.querySelector(".cds--toggle")).not.toBeNull();
  });
});
