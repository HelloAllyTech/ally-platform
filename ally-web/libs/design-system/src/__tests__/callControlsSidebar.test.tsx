import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CallControls, CallSidebar } from "../index";

describe("CallControls", () => {
  it("shows the controls that are shown, marks a toggle as pressed and calls back on click", () => {
    const onMute = vi.fn();
    render(
      <CallControls
        testId="bar"
        controls={[
          { id: "mute", label: "Unmute", icon: <i />, pressed: true, onClick: onMute },
          { id: "focus", label: "Focus", icon: <i />, show: false, onClick: vi.fn() },
          {
            id: "end",
            label: "End",
            icon: <i />,
            tone: "danger",
            disabled: true,
            onClick: vi.fn(),
          },
        ]}
      />,
    );
    expect(screen.getByTestId("bar")).toBeInTheDocument();
    expect(screen.queryByText("Focus")).not.toBeInTheDocument();
    const mute = screen.getByRole("button", { name: "Unmute" });
    expect(mute).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(mute);
    expect(onMute).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "End" })).toBeDisabled();
  });
});

describe("CallSidebar", () => {
  const tabs = [
    { id: "a", label: "First", content: <p>one</p> },
    { id: "b", label: "Second", content: <p>two</p>, badge: 3, badgeTestId: "badge-b" },
  ];

  it("opens the first tab, switches on click and reports the open tab", () => {
    const onActiveChange = vi.fn();
    render(<CallSidebar header={<h2>Head</h2>} tabs={tabs} onActiveChange={onActiveChange} />);
    expect(screen.getByText("Head")).toBeInTheDocument();
    expect(screen.getByText("one")).toBeInTheDocument();
    expect(screen.queryByText("two")).not.toBeInTheDocument();
    expect(screen.getByTestId("badge-b")).toHaveTextContent("3");
    expect(onActiveChange).toHaveBeenLastCalledWith("a");
    fireEvent.click(screen.getByRole("tab", { name: /Second/ }));
    expect(screen.getByText("two")).toBeInTheDocument();
    expect(screen.queryByTestId("badge-b")).not.toBeInTheDocument();
    expect(onActiveChange).toHaveBeenLastCalledWith("b");
  });

  it("falls back to the first tab when the selected one goes away", () => {
    const { rerender } = render(<CallSidebar tabs={tabs} />);
    fireEvent.click(screen.getByRole("tab", { name: /Second/ }));
    rerender(<CallSidebar tabs={tabs.slice(0, 1)} />);
    expect(screen.getByText("one")).toBeInTheDocument();
  });
});
