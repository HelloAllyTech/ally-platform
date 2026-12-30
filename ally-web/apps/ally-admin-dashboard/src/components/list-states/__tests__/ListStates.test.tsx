import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ListError, ListLoading } from "../ListStates";

describe("ListStates", () => {
  it("ListError says what could not be loaded and offers a retry", () => {
    const onRetry = vi.fn();
    render(<ListError what="the users" onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the users.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("ListLoading announces one status with a visible label", () => {
    render(<ListLoading />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  });
});
