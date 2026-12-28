import { render, screen, fireEvent } from "@testing-library/react";
import { vi, describe, it, expect } from "vitest";

import { ToggleSwitch } from "../ToggleSwitch";

describe("ToggleSwitch", () => {
  it("renders with enabled state", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={true} onChange={onChange} label="Test Toggle" />);
    const toggle = screen.getByRole("switch", { name: "Test Toggle" });
    expect(toggle).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "true");
  });

  it("renders with disabled state", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={false} onChange={onChange} label="Test Toggle" />);
    const toggle = screen.getByRole("switch", { name: "Test Toggle" });
    expect(toggle).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("calls onChange when clicked", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={false} onChange={onChange} label="Test Toggle" />);
    fireEvent.click(screen.getByRole("switch", { name: "Test Toggle" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("calls onChange with opposite value when clicked", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={true} onChange={onChange} label="Test Toggle" />);
    fireEvent.click(screen.getByRole("switch", { name: "Test Toggle" }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("is named by its label", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={false} onChange={onChange} label="My Toggle" />);
    expect(screen.getByRole("switch", { name: "My Toggle" })).toBeInTheDocument();
  });

  it("falls back to a default name when no label is given", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={false} onChange={onChange} />);
    expect(screen.getByRole("switch", { name: "Toggle" })).toBeInTheDocument();
  });

  it("is checked when enabled and unchecked when not", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ToggleSwitch enabled={false} onChange={onChange} label="Test Toggle" />,
    );
    expect(screen.getByRole("switch")).toHaveAttribute("data-state", "unchecked");
    rerender(<ToggleSwitch enabled={true} onChange={onChange} label="Test Toggle" />);
    expect(screen.getByRole("switch")).toHaveAttribute("data-state", "checked");
  });
});
