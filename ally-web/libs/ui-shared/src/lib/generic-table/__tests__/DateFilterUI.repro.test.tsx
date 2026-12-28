import React from "react";

import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import "@testing-library/jest-dom";

import DateFilterUI from "../DateFilterUI";

// Mock react-calendar so we don't depend on its DOM, modeling the real
// library's actual v6 behaviour: with `selectRange` and `allowPartialRange`,
// a first click fires onChange with a partial [Date, null] range; a second
// click fires it with the completed [Date, Date] range. Without
// `allowPartialRange`, react-calendar doesn't fire onChange at all on a
// first click — this mock throws in that case, since a plain fabricated
// mock previously hid exactly that real-library behaviour from these tests.
vi.mock("react-calendar", () => ({
  Calendar: ({ onChange, allowPartialRange }: any) => {
    if (!allowPartialRange) {
      throw new Error(
        "DateFilterUI must pass allowPartialRange — without it, react-calendar " +
          "never fires onChange on a first click of a range selection.",
      );
    }
    return (
      <>
        <button onClick={() => onChange([new Date("2024-01-02"), null])}>
          calendar-first-click-partial
        </button>
        <button onClick={() => onChange([new Date("2024-01-02"), new Date("2024-01-03")])}>
          calendar-range
        </button>
      </>
    );
  },
}));

// Presets cover whole days on the user's own calendar, so every time here is local (no "Z"):
// the suite has to pass in any timezone, not only on a UTC machine like CI.
describe("DateFilterUI quick presets", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-05-15T15:45:30.000"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["Today", ["2024-05-15T00:00:00.000", "2024-05-15T23:59:59.999"]],
    ["This week", ["2024-05-12T00:00:00.000", "2024-05-18T23:59:59.999"]],
    ["This month", ["2024-05-01T00:00:00.000", "2024-05-31T23:59:59.999"]],
  ])("applies %s using full calendar-day boundaries", (presetLabel, expectedRange) => {
    const onApply = vi.fn();
    render(<DateFilterUI selectedValues={[]} onApply={onApply} />);

    fireEvent.click(screen.getByText(presetLabel));

    expect(onApply).toHaveBeenCalledWith(expectedRange.map(local => new Date(local).toISOString()));
  });
});
