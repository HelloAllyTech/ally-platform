import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CallControlButton } from "../index";

describe("CallControlButton", () => {
  it("is named by its label, with the unread words after it", () => {
    render(<CallControlButton icon={<svg />} label="Coach" dot="new note" />);
    expect(screen.getByRole("button", { name: /^Coach\s?, new note$/ })).toBeTruthy();
  });

  it("keeps the label as its name when only the icon shows, and passes clicks and state", () => {
    const onClick = vi.fn();
    render(
      <CallControlButton icon={<svg />} label="Mute" iconOnly aria-pressed onClick={onClick} />,
    );
    const button = screen.getByRole("button", { name: "Mute", pressed: true });
    expect(button.textContent).toBe("");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalled();
  });
});
