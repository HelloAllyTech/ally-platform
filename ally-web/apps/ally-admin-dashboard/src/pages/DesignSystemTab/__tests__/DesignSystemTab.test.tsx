import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DesignSystemTab } from "../DesignSystemTab";

// The sample sign-in button needs Google's provider, which the app root supplies.
vi.mock("@react-oauth/google", () => ({ useGoogleLogin: () => () => undefined }));

describe("Design System tab", () => {
  it("shows the live components and nothing editable about the system itself", () => {
    render(<DesignSystemTab />);
    expect(screen.getByRole("heading", { level: 1, name: "Design System" })).toBeInTheDocument();
    for (const id of [
      "colour",
      "type",
      "buttons",
      "forms",
      "data",
      "navigation",
      "feedback",
      "content",
    ]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("switches theme and density on its own wrapper, not on the rest of the app", () => {
    const { container } = render(<DesignSystemTab />);
    const wrapper = container.firstElementChild as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: /Theme: light/ }));
    expect(wrapper).toHaveAttribute("data-theme", "dark");
    // Admin opens compact (owner decision); the button switches to comfortable and back.
    expect(wrapper).toHaveAttribute("data-density", "compact");
    fireEvent.click(screen.getByRole("button", { name: /Density: compact/ }));
    expect(wrapper).not.toHaveAttribute("data-density");
    fireEvent.click(screen.getByRole("button", { name: /Density: comfortable/ }));
    expect(wrapper).toHaveAttribute("data-density", "compact");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
