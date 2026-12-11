import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

/** Hub-fixes 12-10: a failed Needs you read says so in the side panel, never "Nothing is waiting". */
const refetch = vi.hoisted(() => vi.fn());
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: undefined,
    isLoading: false,
    isError: true,
    error: { status: 500 },
    refetch,
  }),
  useReadHubUpdatesMutation: () => [vi.fn()],
}));

const { NeedsQueue } = await import("../needs-you/NeedsQueue");

describe("Needs you list, when it fails to load", () => {
  it("shows Couldn't load · Retry, with no counts and no empty line", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub/needs-you"]}>
        <NeedsQueue />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Nothing is waiting on you/)).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/Couldn't load what needs you\./);
    // No counts beside the list's name, and none in its options.
    expect(screen.queryByTestId("needs-count")).toBeNull();
    fireEvent.focus(screen.getByRole("combobox"));
    const options = screen.getAllByRole("option").map(o => o.textContent);
    expect(options.some(t => /\d/.test(t ?? ""))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });
});
