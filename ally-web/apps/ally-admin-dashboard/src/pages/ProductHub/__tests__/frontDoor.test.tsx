import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  searches: [] as { q: string; skip?: boolean }[],
  results: [] as unknown[],
  oppActivity: [] as { code: string; skip?: boolean }[],
}));

vi.mock("@api/productHubFrontDoor", () => ({
  // Chunk 10f: the composer agent (the Hub setting), off unless a test turns it on.
  useGetHubComposerAgentQuery: () => ({ data: { on: false } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSearchHubQuery: (q: string, opts?: { skip?: boolean }) => {
    api.searches.push({ q, skip: opts?.skip });
    return { data: { query: q, results: api.results }, isFetching: false, isError: false };
  },
  useGetHubIdeaActivityQuery: () => ({
    data: {
      items: [
        {
          id: "e1",
          kind: "idea_created",
          text: "Idea raised",
          actor: { kind: "person", name: "Priya" },
          at: "2026-12-07T09:00:00Z",
        },
        {
          id: "e2",
          kind: "interview_started",
          text: "Interview started",
          actor: { kind: "agent", name: null },
          at: "2026-12-07T09:01:00Z",
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubOpportunityActivityQuery: (code: string, opts?: { skip?: boolean }) => {
    api.oppActivity.push({ code, skip: opts?.skip });
    return { data: { items: [] }, isLoading: false, isError: false, refetch: vi.fn() };
  },
}));

const { HubSearch } = await import("../HubSearch");
const { IdeaActivity, OpportunityActivity } = await import("../ActivityLog");

const Where = () => <span data-testid="where">{useLocation().pathname}</span>;
const renderAt = (el: React.ReactElement) =>
  render(
    <MemoryRouter initialEntries={["/product-hub"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              {el}
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  api.searches = [];
  api.results = [];
  api.oppActivity = [];
  vi.useFakeTimers();
});

const type = (words: string) => {
  const box = screen.getByRole("combobox", { name: "Search the Hub" });
  fireEvent.change(box, { target: { value: words } });
  act(() => {
    vi.advanceTimersByTime(300);
  });
  return box;
};

describe("Hub search", () => {
  it("jumps straight to an Opportunity by its OPP code", () => {
    renderAt(<HubSearch />);
    const box = type("opp-0142");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/roadmap/OPP-0142");
  });

  it("lists what I may see and opens it from its id, not a server path", () => {
    api.results = [
      {
        kind: "idea",
        id: "i-1",
        ideaId: "i-1",
        title: "Offline notes",
        code: null,
        state: "in_interview",
        path: "https://evil.example",
      },
    ];
    renderAt(<HubSearch />);
    const box = type("offline");
    expect(screen.getByRole("option", { name: /Offline notes/ })).toBeTruthy();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/ideas/i-1");
  });

  it("does not search one letter", () => {
    renderAt(<HubSearch />);
    type("o");
    expect(api.searches.every(s => s.skip)).toBe(true);
  });
});

describe("Activity log", () => {
  it("shows one line per event, with who did it", () => {
    vi.useRealTimers();
    renderAt(<IdeaActivity ideaId="i-1" />);
    expect(screen.getByText("Idea raised")).toBeTruthy();
    expect(screen.getByText(/Priya ·/)).toBeTruthy();
    expect(screen.getByText(/The Hub, for you ·/)).toBeTruthy();
  });

  it("on an Opportunity, loads only once opened", () => {
    vi.useRealTimers();
    renderAt(<OpportunityActivity code="OPP-0142" />);
    expect(api.oppActivity.every(a => a.skip)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Activity" }));
    expect(api.oppActivity.at(-1)).toEqual({ code: "OPP-0142", skip: false });
    expect(screen.getByText("Nothing has happened here yet.")).toBeTruthy();
  });
});
