import { render, screen, fireEvent } from "@testing-library/react";
import { vi, describe, it, expect } from "vitest";

import { ToggleSwitch } from "../ToggleSwitch";

describe("ToggleSwitch", () => {
  it("is a switch named by its label, whose text is not drawn", () => {
    render(<ToggleSwitch enabled={true} onChange={vi.fn()} label="Test Toggle" />);
    expect(screen.getByRole("switch", { name: "Test Toggle" })).toBeInTheDocument();
    expect(screen.getByText("Test Toggle")).toHaveClass("sr-only");
  });

  it("falls back to the name Toggle", () => {
    render(<ToggleSwitch enabled={false} onChange={vi.fn()} />);
    expect(screen.getByRole("switch", { name: "Toggle" })).toBeInTheDocument();
  });

  it("exposes its on/off state", () => {
    const { rerender } = render(
      <ToggleSwitch enabled={true} onChange={vi.fn()} label="Test Toggle" />,
    );
    expect(screen.getByRole("switch", { name: "Test Toggle" })).toBeChecked();
    rerender(<ToggleSwitch enabled={false} onChange={vi.fn()} label="Test Toggle" />);
    expect(screen.getByRole("switch", { name: "Test Toggle" })).not.toBeChecked();
  });

  it("calls onChange with the opposite value when clicked", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ToggleSwitch enabled={false} onChange={onChange} label="Test Toggle" />,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Test Toggle" }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<ToggleSwitch enabled={true} onChange={onChange} label="Test Toggle" />);
    fireEvent.click(screen.getByRole("switch", { name: "Test Toggle" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("does nothing when disabled", () => {
    const onChange = vi.fn();
    render(<ToggleSwitch enabled={false} onChange={onChange} label="Test Toggle" disabled />);
    const toggle = screen.getByRole("switch", { name: "Test Toggle" });
    expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });
});
