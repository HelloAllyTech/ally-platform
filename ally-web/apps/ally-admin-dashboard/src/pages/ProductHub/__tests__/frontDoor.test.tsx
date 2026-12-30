import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  searches: [] as { q: string; skip?: boolean }[],
  results: [] as unknown[],
  oppActivity: [] as { code: string; skip?: boolean }[],
  access: { permissions: [] as string[], features: [] as string[] },
}));

vi.mock("@pages/Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => api.access,
}));

vi.mock("@api/productHubFrontDoor", () => ({
  // Chunk 10f: the composer agent (the Hub setting), off unless a test turns it on.
  useGetHubComposerAgentQuery: () => ({ data: { on: false } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSearchHubQuery: (q: string, opts?: { skip?: boolean }) => {
    api.searches.push({ q, skip: opts?.skip });
    const data = { query: q, results: api.results };
    return { data, currentData: data, isFetching: false, isError: false };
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
const { FeatureToggleKey, Permissions } = await import("@constants");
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
  api.access = { permissions: [], features: [] };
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

  // Audit 12-10 #23: the last words' hits never show (or open) while new words are being searched.
  it("says Searching… while the words change, and Enter opens nothing stale", () => {
    api.results = [
      {
        kind: "idea",
        id: "i-1",
        ideaId: "i-1",
        title: "Offline notes",
        code: null,
        state: "in_interview",
        path: null,
      },
    ];
    renderAt(<HubSearch />);
    const box = type("offline");
    expect(screen.getByRole("option", { name: /Offline notes/ })).toBeTruthy();
    fireEvent.change(box, { target: { value: "offline sync" } });
    expect(screen.queryByRole("option", { name: /Offline notes/ })).toBeNull();
    expect(screen.getByText("Searching…")).toBeTruthy();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/product-hub");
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

  const bugResult = {
    kind: "old_roadmap",
    id: "i-9",
    ideaId: "i-9",
    title: "An app user's report (OPP-0993)",
    code: "OPP-0993",
    state: "not_started",
    path: "/product-hub/ideas/i-9",
    bugReportId: "rep-993",
  };

  it("tags an old Roadmap bug report Bug and opens the Hub's bug page for it", () => {
    api.access = {
      permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
      features: [FeatureToggleKey.PRODUCT_ROADMAP, FeatureToggleKey.PRODUCT_HUB],
    };
    api.results = [bugResult];
    renderAt(<HubSearch />);
    type("report");
    const row = screen.getByRole("option", { name: /OPP-0993/ });
    expect(row.textContent).toContain("Bug");
    expect(row.textContent).not.toContain("Idea");
    fireEvent.mouseDown(row);
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/bugs/report/rep-993");
  });

  it("Enter on a bug report's exact code opens the bug, not an Opportunity", () => {
    api.access = {
      permissions: [Permissions.VIEW_PRODUCT_ROADMAP],
      features: [FeatureToggleKey.PRODUCT_ROADMAP],
    };
    api.results = [bugResult];
    renderAt(<HubSearch />);
    const box = type("OPP-0993");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/bugs/report/rep-993");
  });

  it("lists a bug report without a link for someone who can't open Bugs", () => {
    api.results = [bugResult];
    renderAt(<HubSearch />);
    const box = type("OPP-0993");
    const row = screen.getByRole("option", { name: /OPP-0993/ });
    expect(row.textContent).toContain("Bug");
    expect(row.getAttribute("aria-disabled")).toBe("true");
    fireEvent.mouseDown(row);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/product-hub");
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
