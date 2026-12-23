import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NoteFeed } from "../home/NoteFeed";

const state = vi.hoisted(() => ({
  data: undefined as unknown,
  withdraw: vi.fn(),
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, m: string) => m }));
vi.mock("@api/productHubNotes", () => ({
  useGetHubNotesFeedInfiniteQuery: () => ({
    data: {
      pages: [
        {
          items: ((state.data ?? []) as Record<string, unknown>[]).map(n => ({
            kind: "note",
            authorUserId: 1,
            at: n.createdAt,
            ...n,
          })),
          people: [],
          next: null,
        },
      ],
    },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
  }),
  useWithdrawHubNoteMutation: () => [
    (id: string) => ({ unwrap: () => Promise.resolve(state.withdraw(id)) }),
    { isLoading: false },
  ],
}));
vi.mock("@pages/Roadmap/components/RoadmapDropdown", () => ({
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
vi.mock("../HubControls", () => ({
  TextInput: (p: {
    id: string;
    labelText: string;
    value: string;
    onChange: React.ChangeEventHandler<HTMLInputElement>;
  }) => <input id={p.id} aria-label={p.labelText} value={p.value} onChange={p.onChange} />,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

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
  beforeEach(() => vi.clearAllMocks());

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

  it("says the agent has read my note, with no Withdraw, once it cannot be withdrawn", () => {
    state.data = [note("a", { mine: true, canWithdraw: false })];
    render(<NoteFeed />);
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    expect(screen.getByText("Read by the agent")).toBeTruthy();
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
    render(
      <MemoryRouter>
        <NoteFeed />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Pause a roleplay" });
    expect(link.getAttribute("href")).toBe("/product-hub/notes/p");
    const rows = screen.getAllByRole("listitem").map(li => li.textContent ?? "");
    expect(rows.filter(t => /Plan from Claude Code/.test(t))).toHaveLength(1);
    // The row is the title alone: the summary waits on the plan's own page.
    expect(screen.queryByText(/lose their place/)).toBeNull();
    // Its summary's words are still found by the search.
    fireEvent.change(screen.getByLabelText("Search notes"), { target: { value: "call drops" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("searches words and people, filters to mine or one person, and sorts", () => {
    state.data = [
      note("a", { body: "pause a roleplay", authorName: "Zed", createdAt: "2026-12-20T09:00:00Z" }),
      note("b", { body: "dark mode", authorName: "Asha", createdAt: "2026-12-21T09:00:00Z" }),
      note("c", {
        body: "export logs",
        authorName: "Me",
        mine: true,
        createdAt: "2026-12-22T09:00:00Z",
      }),
    ];
    render(<NoteFeed />);
    const order = () => screen.getAllByRole("listitem").map(li => li.textContent?.split(" · ")[0]);
    expect(order()[0]).toMatch(/export logs/);
    fireEvent.change(screen.getByTestId("note-feed-sort"), { target: { value: "oldest" } });
    expect(order()[0]).toMatch(/pause a roleplay/);
    fireEvent.change(screen.getByTestId("note-feed-sort"), { target: { value: "author" } });
    expect(order()[0]).toMatch(/dark mode/);
    fireEvent.change(screen.getByTestId("note-feed-filter"), { target: { value: "mine" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(screen.getByTestId("note-feed-filter"), { target: { value: "person:Zed" } });
    expect(screen.getByText(/pause a roleplay/)).toBeTruthy();
    fireEvent.change(screen.getByTestId("note-feed-filter"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Search notes"), { target: { value: "ASHA" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByTestId("note-feed-count").textContent).toBe("1 of 3");
    fireEvent.change(screen.getByLabelText("Search notes"), { target: { value: "zzz" } });
    expect(screen.getByTestId("note-feed-no-match")).toBeTruthy();
  });
});
