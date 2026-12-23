import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

const seed = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetStaffShelfPartsQuery: () => ({ data: [], error: undefined }),
  useSeedStaffShelfMutation: () => [seed, { isLoading: false }],
  useSignOffShelfPartMutation: () => [vi.fn()],
  useRetireShelfPartMutation: () => [vi.fn()],
}));

// eslint-disable-next-line import/first
import { ShelfPartsPanel } from "../panels/ShelfAdmin";

/** FX21 TA-30: "Parts added: 37" is a confirmation, never the pink error box. */
describe("Shelf parts: the seed result", () => {
  it("confirms a finished seed politely, not as an error", async () => {
    seed.mockReturnValue({ unwrap: () => Promise.resolve({ added: 37 }) });
    const { container } = render(<ShelfPartsPanel />);

    fireEvent.click(screen.getByRole("button", { name: /Add the template parts/ }));

    const confirmation = await screen.findByText("Parts added: 37");
    expect(confirmation.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(container.querySelector(".ally-notice--error")).toBeNull();
  });

  it("still shows a failed seed as an error", async () => {
    seed.mockReturnValue({ unwrap: () => Promise.reject({ data: {} }) });
    render(<ShelfPartsPanel />);

    fireEvent.click(screen.getByRole("button", { name: /Add the template parts/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work. Try again.");
  });
});
