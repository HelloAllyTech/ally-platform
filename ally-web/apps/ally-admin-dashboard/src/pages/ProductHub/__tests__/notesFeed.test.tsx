import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** 12-22: the team's notes feed, newest first by day, with a filter by person. */
const s = vi.hoisted(() => ({
  feed: {} as Record<string, unknown>,
  args: [] as unknown[],
  next: vi.fn(),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("@api/productHubNotes", () => ({
  useGetHubNotesFeedInfiniteQuery: (arg: unknown) => {
    s.args.push(arg);
    return { fetchNextPage: s.next, refetch: vi.fn(), ...s.feed };
  },
}));
vi.mock("../useHubSignedIn", async importOriginal => ({
  ...(await importOriginal<object>()),
  useHubSignedIn: () => ({ name: "Gopi", initials: "GO", userId: 1 }),
}));

const { NotesFeed } = await import("../notes/NotesFeed");
const { dayLabel, feedDays } = await import("../notes/feedModel");

const today = new Date();
today.setHours(10, 30, 0, 0);
const item = (over: Record<string, unknown> = {}) => ({
  kind: "note",
  id: "n1",
  authorUserId: 2,
  authorName: "Asha Rao",
  body: "Learners skip the debrief",
  input: "typed",
  at: today.toISOString(),
  mine: false,
  ...over,
});
const people = [
  { userId: 2, name: "Asha Rao", count: 2 },
  { userId: 1, name: "Gopi", count: 1 },
];
const loaded = (items: unknown[], who: unknown[] = people, over = {}) => {
  const data = { pages: [{ items, people: who, next: null }], pageParams: [null] };
  s.feed = { data, currentData: data, hasNextPage: false, ...over };
};
const Address = () => <output data-testid="address">{useLocation().search}</output>;
const show = (path = "/product-hub/notes") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/notes" element={<NotesFeed />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );

beforeEach(() => {
  s.args = [];
  s.next.mockReset().mockResolvedValue({ isError: true });
});

describe("the notes feed", () => {
  it("shows each note's writer, time and words, and opens a note or its interview", () => {
    loaded([
      item(),
      item({ id: "n2", mine: true, authorUserId: 1, authorName: "Gopi", input: "spoken" }),
      item({ id: "i1", kind: "interview" }),
    ]);
    show();
    const rows = screen.getAllByTestId("hub-feed-row");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("Asha Rao")).toBeTruthy();
    expect(within(rows[0]).getByText("Learners skip the debrief")).toBeTruthy();
    expect(within(rows[1]).getByText("Spoken")).toBeTruthy();
    expect(within(rows[2]).getByText("Detailed note")).toBeTruthy();
    const href = (row: HTMLElement) => within(row).getByRole("link").getAttribute("href");
    expect(rows.map(href)).toEqual([
      "/product-hub/notes/n1",
      "/product-hub/notes/n2",
      "/product-hub/ideas/i1",
    ]);
    expect(within(rows[0]).getByRole("link", { name: "Open Asha Rao's note, 10:30" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open your note, 10:30" })).toBeTruthy();
  });

  it("filters by person, yourself first, and keeps the choice in the address", () => {
    loaded([item()]);
    show();
    const select = screen.getByLabelText("Show notes from") as HTMLSelectElement;
    expect([...select.options].map(o => o.text)).toEqual([
      "Everyone (3)",
      "You (1)",
      "Asha Rao (2)",
    ]);
    fireEvent.change(select, { target: { value: "2" } });
    expect(screen.getByTestId("address").textContent).toBe("?from=2");
    expect(s.args[s.args.length - 1]).toEqual({ author: 2 });
    fireEvent.change(select, { target: { value: "" } });
    expect(screen.getByTestId("address").textContent).toBe("");
  });

  it("ignores a filter in the address that isn't a person", () => {
    loaded([item()]);
    show("/product-hub/notes?from=abc");
    expect(s.args[0]).toEqual({ author: undefined });
  });

  it("while a newly picked person loads, shows loading and not the last person's notes", () => {
    loaded([item()]);
    s.feed = { ...s.feed, currentData: undefined };
    show("/product-hub/notes?from=1");
    expect(screen.queryAllByTestId("hub-feed-row")).toHaveLength(0);
    expect(screen.getByText("Loading notes…")).toBeTruthy();
    expect(screen.getByLabelText("Show notes from")).toBeTruthy();
  });

  it("invites the first note when there are none, with no filter to use", () => {
    loaded([], []);
    show();
    expect(screen.getByText("No notes yet")).toBeTruthy();
    expect(screen.queryByLabelText("Show notes from")).toBeNull();
    expect(screen.getByRole("link", { name: "Write a note" }).getAttribute("href")).toBe(
      "/product-hub",
    );
  });

  it("offers a way back when the picked person has nothing now", () => {
    loaded([]);
    show("/product-hub/notes?from=9");
    expect(screen.queryByText("No notes yet")).toBeNull();
    expect(screen.getByRole("link", { name: "Show everyone's" })).toBeTruthy();
  });

  it("says so when it didn't load, and loads older notes on request", async () => {
    s.feed = { isError: true };
    const { unmount } = show();
    expect(screen.getByText(/Notes didn't load\./)).toBeTruthy();
    unmount();
    loaded([item()], people, { hasNextPage: true });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Show older notes" }));
    expect(s.next).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Older notes didn't load. Try again.")).toBeTruthy();
  });
});

describe("the feed's days", () => {
  const now = new Date(2026, 11, 22, 12);
  it("names today, yesterday, then the date, with the year only when it differs", () => {
    expect(dayLabel(new Date(2026, 11, 22, 1), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 21, 23), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 18), now)).toBe("Friday 18 December");
    expect(dayLabel(new Date(2025, 11, 18), now)).toBe("Thursday 18 December 2025");
  });

  it("keeps a row once when a new note pushed it onto the next page too", () => {
    const at = new Date(2026, 11, 22, 9).toISOString();
    const days = feedDays([item({ at }), item({ at })] as never, now);
    expect(days.map(d => d.items.length)).toEqual([1]);
  });
});
