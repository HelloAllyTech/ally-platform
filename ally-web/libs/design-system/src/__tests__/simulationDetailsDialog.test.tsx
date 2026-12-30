import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SimulationDetailsDialog } from "../index";

const base = {
  open: true,
  onClose: vi.fn(),
  heading: "Simulation Preview",
  title: "Test Simulation",
  description: <p>This is a test simulation description</p>,
  coverImageUrl: "https://example.com/image.jpg",
};

describe("SimulationDetailsDialog", () => {
  it("renders nothing while closed", () => {
    render(<SimulationDetailsDialog {...base} open={false} />);
    expect(screen.queryByText("Test Simulation")).not.toBeInTheDocument();
  });

  it("shows the heading, title, scenario label and description", () => {
    render(<SimulationDetailsDialog {...base} scenarioLabel="Custom:" />);
    expect(screen.getByRole("dialog", { name: "Simulation Preview" })).toBeInTheDocument();
    expect(screen.getByText("Test Simulation")).toBeInTheDocument();
    expect(screen.getByText("Custom:")).toBeInTheDocument();
    expect(screen.getByText("This is a test simulation description")).toBeInTheDocument();
  });

  it("shows the cover picture, or the video instead when there is one", () => {
    const { rerender } = render(<SimulationDetailsDialog {...base} />);
    expect(screen.getByAltText("Test Simulation")).toHaveAttribute(
      "src",
      "https://example.com/image.jpg",
    );
    rerender(<SimulationDetailsDialog {...base} coverVideoUrl="https://example.com/video.mp4" />);
    expect(document.querySelector("video")).toHaveAttribute("src", "https://example.com/video.mp4");
    expect(document.querySelector('img[alt="Test Simulation"]')).not.toBeInTheDocument();
  });

  it("offers the actions it is given, calls them, and disables the primary while loading", () => {
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();
    const { rerender } = render(
      <SimulationDetailsDialog
        {...base}
        primary={{ label: "Start", onClick: onPrimary }}
        secondary={{ label: "Cancel", onClick: onSecondary }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
    rerender(
      <SimulationDetailsDialog
        {...base}
        primary={{ label: "Start", onClick: onPrimary, loading: true }}
      />,
    );
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  });

  it("has no action buttons in the read-only view, and Escape closes it", () => {
    const onClose = vi.fn();
    render(<SimulationDetailsDialog {...base} onClose={onClose} />);
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("lists trigger warnings under their label, and extra content above the card", () => {
    render(
      <SimulationDetailsDialog
        {...base}
        triggerWarnings={[
          { id: "1", name: "Warning 1" },
          { id: "2", name: "Warning 2" },
        ]}
        triggerWarningsLabel="Heads up:"
        extra={<div>Language picker</div>}
      />,
    );
    expect(screen.getAllByText("Heads up:").length).toBeGreaterThan(0);
    expect(screen.getByText("Warning 1")).toBeInTheDocument();
    expect(screen.getByText("Warning 2")).toBeInTheDocument();
    expect(screen.getByText("Language picker")).toBeInTheDocument();
  });
});
