import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MaxActiveUsersDialog } from "../index";

const translations = {
  title: "We're at capacity",
  description: "Too many people are practising right now.",
  retry: "Try again",
  manualRetry: "Next try in {seconds}s",
  autoRetry: "Trying again in {seconds}s",
};

const setup = (open = true) => {
  const onRetry = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <MaxActiveUsersDialog
      open={open}
      onClose={onClose}
      onRetry={onRetry}
      translations={translations}
    />,
  );
  return { onRetry, onClose, ...view };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("MaxActiveUsersDialog", () => {
  it("shows the message and nothing when closed", () => {
    const { rerender } = setup(false);
    expect(screen.queryByText("We're at capacity")).toBeNull();
    rerender(
      <MaxActiveUsersDialog open onClose={vi.fn()} onRetry={vi.fn()} translations={translations} />,
    );
    expect(screen.getByRole("dialog", { name: "We're at capacity" })).toBeInTheDocument();
    expect(screen.getByText("Too many people are practising right now.")).toBeInTheDocument();
  });

  it("counts down and retries by itself after 30 seconds", () => {
    const { onRetry } = setup();
    expect(screen.getByText("Trying again in 30s")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.getByText("Trying again in 25s")).toBeInTheDocument();
    expect(onRetry).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(25000));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Trying again in 30s")).toBeInTheDocument();
  });

  it("retries on click, then blocks the button for 30 seconds", () => {
    const { onRetry } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    expect(screen.getByText("Next try in 30s")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(30000));
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByText("Trying again in 30s")).toBeInTheDocument();
  });

  it("closes from the close button", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
