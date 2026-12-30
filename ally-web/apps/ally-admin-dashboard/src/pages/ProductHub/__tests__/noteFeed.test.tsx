import React from "react";

import { fireEvent, render as renderBare, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NoteFeed } from "../home/NoteFeed";

const state = vi.hoisted(() => ({
  data: undefined as unknown,
  page: {} as Record<string, unknown>,
  asked: vi.fn(),
  more: vi.fn(),
  withdraw: vi.fn(),
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, m: string) => m }));
vi.mock("@api/productHubNotes", () => ({
  FEED_MORE: 10,
  useGetHubNotesFeedInfiniteQuery: (asked: unknown) => ({
    ...(state.asked(asked) as object),
    data: {
      pages: [
        {
          items: ((state.data ?? []) as Record<string, unknown>[]).map(n => ({
            kind: "note",
            authorUserId: 1,
            at: n.createdAt,
            ...n,
          })),
          people: (state.data as unknown[])?.length
            ? [
                { userId: 1, name: "Asha", count: 1 },
                { userId: 7, name: "Zed", count: 1 },
              ]
            : [],
          total: ((state.data ?? []) as unknown[]).length,
          oldRoadmap: 0,
          ...state.page,
        },
      ],
    },
    isLoading: false,
    isError: false,
    hasNextPage: Number(state.page.total ?? 0) > ((state.data ?? []) as unknown[]).length,
    fetchNextPage: state.more,
    isFetchingNextPage: false,
  }),
  useWithdrawHubNoteMutation: () => [
    (id: string) => ({ unwrap: () => Promise.resolve(state.withdraw(id)) }),
    { isLoading: false },
  ],
}));
vi.mock("@pages/ProductHub/components/RoadmapDropdown", () => ({
  RoadmapDropdown: (p: {
    id: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (v: string) => void;
  }) => (
    <select data-testid={p.id} value={p.value} onChange={e => p.onChange(e.target.value)}>
      {p.options.map(o => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const render = (ui: React.ReactElement) => renderBare(<MemoryRouter>{ui}</MemoryRouter>);

const note = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  body: `body ${id}`,
  source: "person",
  input: "typed",
  authorName: "Asha",
  createdAt: "2026-12-22T09:00:00.000Z",
  withdrawnAt: null,
  mine: false,
  canWithdraw: false,
  ...over,
});

describe("NoteFeed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.page = {};
  });

  it("says what the feed is for when nobody has posted", () => {
    state.data = [];
    render(<NoteFeed />);
    expect(screen.getByTestId("note-feed-empty").textContent).toMatch(/everyone on the roadmap/);
  });

  it("lists everyone's notes with their author, and lets only the author withdraw", () => {
    state.data = [note("a", { mine: true, canWithdraw: true, authorName: "Me" }), note("b")];
    render(<NoteFeed />);
    expect(screen.getByText("body a")).toBeTruthy();
    expect(screen.getByText("body b")).toBeTruthy();
    expect(screen.getAllByRole("listitem").some(li => /Asha/.test(li.textContent ?? ""))).toBe(
      true,
    );
    const withdraw = screen.getAllByRole("button", { name: "Withdraw" });
    expect(withdraw).toHaveLength(1);
    fireEvent.click(withdraw[0]);
    expect(state.withdraw).toHaveBeenCalledWith("a");
  });

  it("says where each note stands, and opens its page from anywhere on the card (12-24)", () => {
    state.data = [
      note("a", { mine: true, canWithdraw: true, status: "unread" }),
      note("b", { status: "released" }),
      note("c", { kind: "interview", status: null }),
      note("d"),
    ];
    render(<NoteFeed />);
    expect(screen.getAllByTestId("note-status").map(t => t.textContent)).toEqual([
      "Not read yet",
      "Released",
    ]);
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("body a")).toMatch(/\/notes\/a$/);
    expect(href("body c")).toMatch(/\/ideas\/c$/);
    expect(screen.getAllByText(/^You · /)).toHaveLength(1);
  });

  it("marks a plan saved from Claude Code, shows its title and opens its summary (12-23)", () => {
    state.data = [
      note("p", {
        input: "plan",
        body: "Pause a roleplay\n\nLearners lose their place when a call drops.",
        authorName: "Asha",
      }),
      note("b"),
    ];
    render(<NoteFeed />);
    const link = screen.getByRole("link", { name: "Pause a roleplay" });
    expect(link.getAttribute("href")).toBe("/product-hub/notes/p");
    const rows = screen.getAllByRole("listitem").map(li => li.textContent ?? "");
    expect(rows.filter(t => /Plan from Claude Code/.test(t))).toHaveLength(1);
    // The row is the title alone: the summary waits on the plan's own page.
    expect(screen.queryByText(/lose their place/)).toBeNull();
  });

  it("asks the server to search, filter and sort every note, not only the ones here (12-28)", async () => {
    state.data = [note("a")];
    state.page = { total: 141, oldRoadmap: 120 };
    render(<NoteFeed />);
    const asked = () => state.asked.mock.lastCall?.[0];
    expect(asked()).toEqual({});
    const pick = (id: string, value: string) =>
      fireEvent.change(screen.getByTestId(id), { target: { value } });
    pick("note-feed-sort", "oldest");
    pick("note-feed-filter", "person:7");
    expect(asked()).toEqual({ author: 7, sort: "oldest" });
    pick("note-feed-filter", "old");
    pick("note-feed-sort", "newest");
    expect(asked()).toEqual({ oldRoadmap: true });
    pick("note-feed-filter", "mine");
    fireEvent.change(screen.getByLabelText("Search notes"), { target: { value: " reports " } });
    // Not on every letter: once the typing stops.
    expect(asked()).toEqual({ mine: true });
    await waitFor(() => expect(asked()).toEqual({ mine: true, q: "reports" }));
  });

  it("shows how many there are, and ten more at a time (12-28)", () => {
    state.data = [note("a"), note("b")];
    state.page = { total: 141 };
    const { unmount } = render(<NoteFeed />);
    expect(screen.getByTestId("note-feed-count").textContent).toBe("2 of 141 notes");
    fireEvent.click(screen.getByRole("button", { name: "Show 10 more" }));
    expect(state.more).toHaveBeenCalled();
    expect(screen.queryByRole("option", { name: "Old Roadmap" })).toBeNull();
    unmount();
    state.page = { total: 5 };
    render(<NoteFeed />);
    expect(screen.getByRole("button", { name: "Show 3 more" })).toBeTruthy();
  });

  it("says when nothing matches, and keeps the search on screen", () => {
    state.data = [];
    state.page = { people: [{ userId: 1, name: "Asha", count: 3 }], total: 0 };
    render(<NoteFeed />);
    expect(screen.getByTestId("note-feed-no-match")).toBeTruthy();
    expect(screen.getByLabelText("Search notes")).toBeTruthy();
  });

  it("marks an old Roadmap idea with its number and the day it was written (12-28)", () => {
    state.data = [
      note("o", {
        body: "Printed reports\n\nOne page a month.",
        createdAt: "2025-11-30T09:00:00Z",
        oldRoadmapCode: "OPP-0801",
      }),
    ];
    render(<NoteFeed />);
    const row = screen.getByRole("listitem").textContent;
    expect(row).toMatch(/Printed reports\nOne page a month\./);
    expect(row).toMatch(/Asha · 30 Nov 2025 · Old Roadmap OPP-0801/);
  });
});
