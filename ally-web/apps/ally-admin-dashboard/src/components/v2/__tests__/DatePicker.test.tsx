import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DatePicker } from "../Forms";

const labels = {
  date: "Choose a date",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  today: "Today",
} as React.ComponentProps<typeof DatePicker>["labels"];

const open = (today: string) =>
  render(
    <DatePicker
      label="Expires"
      value=""
      onChange={() => undefined}
      labels={labels}
      format={v => v}
      today={today}
    />,
  );

describe("DatePicker month paging", () => {
  it("never skips February when paging forward from the 29th, 30th or 31st", () => {
    open("2026-12-29");
    fireEvent.click(screen.getByRole("button", { name: /^Expires/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("January 2027")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("February 2027")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sunday, 28 February 2027" })).toBeInTheDocument();
  });

  it("goes back across a short month too", () => {
    open("2027-03-31");
    fireEvent.click(screen.getByRole("button", { name: /^Expires/ }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByText("February 2027")).toBeInTheDocument();
  });
});
