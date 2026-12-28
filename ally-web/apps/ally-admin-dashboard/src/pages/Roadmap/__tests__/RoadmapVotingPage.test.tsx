import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Permissions, ROUTES, en } from "@constants";
import type { RoadmapPairIdea, RoadmapVotingPair, RoadmapVotingState } from "@types";

const mockNext = vi.fn();
const mockPick = vi.fn();
const mockSkip = vi.fn();
const mockRefetch = vi.fn();
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetNextRoadmapPairQuery: (arg: unknown) => mockNext(arg),
  usePickRoadmapPairMutation: () => [mockPick, { isLoading: false }],
  useSkipRoadmapPairMutation: () => [mockSkip, { isLoading: false }],
  // The Queue's tab order (the tab row this page draws): no saved order, so the default one.
  useGetUserPreferencesQuery: () => ({ data: undefined }),
  useUpdateUserPreferencesMutation: () => [vi.fn(), { isLoading: false }],
}));

// The Search button on the row under the tabs mounts quick open, which reads the store.
vi.mock("../components/QuickOpen", () => ({ QuickOpen: () => null }));

// The drawer's idea page has its own tests; here it only has to be opened on the right idea.
vi.mock("../components/IdeaView", () => ({
  IdeaView: ({ code, onOpenFull }: { code: string; onOpenFull?: () => void }) => (
    <div data-testid="idea-view">
      {code}
      <button type="button" onClick={onOpenFull}>
        full-page
      </button>
    </div>
  ),
}));

import { RoadmapVotingPage } from "../RoadmapVotingPage";

const copy = en.roadmapVoting;

const ideaA: RoadmapPairIdea = {
  id: "opp-a",
  code: "OPP-0972",
  displayCode: "IDEA-0972",
  title: "Phone-OTP sign-up for self-serve learners",
  body: "Let a visitor create an account with a phone number.\nNo admin needed.",
  effort: "m",
  productGoal: "Learning",
  stage: "new",
};
const ideaB: RoadmapPairIdea = {
  id: "opp-b",
  code: "OPP-0958",
  displayCode: "IDEA-0958",
  title: "AI spend guardrails",
  body: null,
  effort: null,
  productGoal: "Platform",
  stage: "new",
};

const query = (over: Record<string, unknown> = {}) => ({
  data: {
    pair: { pickId: "pick-1", a: ideaA, b: ideaB },
    answeredToday: 0,
  } as RoadmapVotingState,
  isLoading: false,
  isFetching: false,
  isError: false,
  refetch: mockRefetch,
  ...over,
});

/** A mutation trigger's result: RTK Query's `.unwrap()`. */
const resolves = () => ({ unwrap: () => Promise.resolve({}) });
const rejects = () => ({ unwrap: () => Promise.reject({ status: 500 }) });

// Someone who can vote: the tab row reads that from the store, and shows Prioritize only to them.
const renderPage = () => {
  const store = configureStore({
    reducer: { user: () => ({ permissions: [Permissions.VOTE_PRODUCT_ROADMAP], features: [] }) },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[ROUTES.ROADMAP_VOTING]}>
        <RoadmapVotingPage />
      </MemoryRouter>
    </Provider>,
  );
};

/** The window's width decides the breakpoint: 1440 is a desktop's board, 800 a tablet, 375 a phone. */
const setWidth = (value: number) =>
  Object.defineProperty(window, "innerWidth", { configurable: true, value });

/** `n` pairs of ideas of their own, `pick-1`… with `IDEA-1a`/`IDEA-1b`… */
const pairsOf = (n: number): RoadmapVotingPair[] =>
  Array.from({ length: n }, (_, i) => ({
    pickId: `pick-${i + 1}`,
    a: { ...ideaA, id: `opp-${i + 1}a`, code: `OPP-${i + 1}a`, displayCode: `IDEA-${i + 1}a` },
    b: { ...ideaB, id: `opp-${i + 1}b`, code: `OPP-${i + 1}b`, displayCode: `IDEA-${i + 1}b` },
  }));

describe("RoadmapVotingPage", () => {
  const width = window.innerWidth;
  afterEach(() => setWidth(width));
  beforeEach(() => {
    // jsdom's default width is a tablet's: one pair at a time.
    setWidth(800);
    mockNext.mockReset().mockReturnValue(query());
    mockPick.mockReset().mockReturnValue(resolves());
    mockSkip.mockReset().mockReturnValue(resolves());
    mockRefetch.mockReset();
  });

  it("shows exactly one pair: both ideas in full, each with its own Choose button", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: copy.title })).toBeInTheDocument();
    const first = screen.getByTestId("voting-card-1-1");
    const second = screen.getByTestId("voting-card-1-2");
    expect(first).toHaveTextContent("IDEA-0972");
    expect(first).toHaveTextContent(ideaA.title);
    expect(first).toHaveTextContent("Medium · Learning");
    expect(first).toHaveTextContent(/No admin needed\./);
    expect(second).toHaveTextContent("IDEA-0958");
    expect(second).toHaveTextContent("AI spend guardrails");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("button", { name: copy.choose("IDEA-0972") })).toBeEnabled();
    expect(screen.getByRole("button", { name: copy.choose("IDEA-0958") })).toBeEnabled();
    expect(screen.getByRole("button", { name: copy.skip })).toBeEnabled();
  });

  it("opens each idea in a new tab without leaving the pair", () => {
    renderPage();

    const link = screen.getByRole("link", { name: copy.openIdeaLabel("IDEA-0972") });
    expect(link).toHaveAttribute("href", "/roadmap/i/IDEA-0972");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("records the card you choose as your pick in this pair", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.choose("IDEA-0958") }));

    await waitFor(() =>
      expect(mockPick).toHaveBeenCalledWith({ pickId: "pick-1", opportunityId: "opp-b" }),
    );
    expect(mockSkip).not.toHaveBeenCalled();
  });

  it("skips the pair, recording no pick", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.skip }));

    await waitFor(() => expect(mockSkip).toHaveBeenCalledWith({ pickId: "pick-1" }));
    expect(mockPick).not.toHaveBeenCalled();
  });

  it("asks for one pair on a tablet", () => {
    renderPage();
    expect(mockNext).toHaveBeenCalledWith({ count: 1 });
  });

  it("holds only the pair being saved, until it has been answered", async () => {
    let settle: () => void = () => undefined;
    mockPick.mockReturnValue({
      unwrap: () => new Promise(resolve => (settle = () => resolve({}))),
    });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.choose("IDEA-0972") }));

    expect(screen.getByRole("button", { name: copy.saving })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.choose("IDEA-0958") })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.skip })).toBeDisabled();
    settle();
    // Answered: the pair leaves at once, before the server's replacement arrives.
    await waitFor(() => expect(screen.queryByTestId("voting-card-1-1")).toBeNull());
  });

  it("says so, and keeps the pair, when a choice couldn't be saved", async () => {
    mockPick.mockReturnValue(rejects());
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.choose("IDEA-0972") }));

    expect(await screen.findByTestId("voting-failure")).toHaveTextContent(copy.pickFailed);
    expect(screen.getByTestId("voting-card-1-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.choose("IDEA-0972") })).toBeEnabled();
  });

  it("says so when a skip couldn't be saved", async () => {
    mockSkip.mockReturnValue(rejects());
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.skip }));

    expect(await screen.findByTestId("voting-failure")).toHaveTextContent(copy.skipFailed);
  });

  it("counts what you have answered today, and shows nothing at zero", () => {
    mockNext.mockReturnValue(
      query({ data: { pair: { pickId: "p", a: ideaA, b: ideaB }, answeredToday: 4 } }),
    );
    const { unmount } = renderPage();
    expect(screen.getByTestId("voting-count")).toHaveTextContent("4 answered today");
    unmount();

    mockNext.mockReturnValue(query());
    renderPage();
    expect(screen.queryByTestId("voting-count")).toBeNull();
  });

  it("is empty only when fewer than two ideas are open for votes", () => {
    mockNext.mockReturnValue(query({ data: { pair: null, answeredToday: 2 } }));
    renderPage();

    expect(screen.getByTestId("voting-empty")).toHaveTextContent(copy.empty);
    expect(screen.queryByRole("button", { name: copy.skip })).toBeNull();
  });

  it("offers a retry when the pair didn't load", () => {
    mockNext.mockReturnValue(query({ data: undefined, isError: true }));
    renderPage();

    expect(screen.getByTestId("voting-error")).toHaveTextContent(copy.loadFailed);
    fireEvent.click(screen.getByRole("button", { name: copy.retry }));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it("shows a loading state while the first pair is on its way", () => {
    mockNext.mockReturnValue(query({ data: undefined, isLoading: true }));
    renderPage();

    expect(screen.getByTestId("voting-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("voting-card-1-1")).toBeNull();
  });

  it("is the Queue row's second tab, right after Drafts, and selected", () => {
    renderPage();

    const row = screen.getByRole("list", { name: en.roadmapV2.viewsLabel });
    const labels = Array.from(row.querySelectorAll("button")).map(b => b.textContent?.trim());
    expect(labels.slice(0, 2)).toEqual([en.roadmapV2.drafts.tab, copy.tab]);
    expect(labels.slice(-2)).toEqual(["All", "My To Do"]);
    expect(screen.getByRole("button", { name: copy.tab })).toHaveAttribute("aria-pressed", "true");
  });

  it("has the same Filter / Sort / Search row as every tab: Filter and Sort greyed, Search works", () => {
    renderPage();

    const bar = screen.getByRole("group", { name: en.roadmapV2.listBarLabel });
    // The pairs are picked for you, so there is nothing to filter or sort; the row says why.
    const filter = within(bar).getByRole("button", { name: en.roadmapV2.filter.button });
    expect(filter).toBeDisabled();
    expect(filter).toHaveAttribute("title", copy.barHint);
    expect(within(bar).getByText(copy.sortPicked)).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: en.roadmapV2.quickOpen.open })).toBeEnabled();
  });
});

describe("RoadmapVotingPage on a laptop or desktop: a board of pairs", () => {
  const width = window.innerWidth;
  afterEach(() => setWidth(width));
  beforeEach(() => {
    setWidth(1440);
    mockNext
      .mockReset()
      .mockReturnValue(
        query({ data: { pair: pairsOf(5)[0], pairs: pairsOf(5), answeredToday: 1 } }),
      );
    mockPick.mockReset().mockReturnValue(resolves());
    mockSkip.mockReset().mockReturnValue(resolves());
    mockRefetch.mockReset();
  });

  it("asks for five pairs and shows each as a row of its own", () => {
    renderPage();

    expect(mockNext).toHaveBeenCalledWith({ count: 5 });
    for (let n = 1; n <= 5; n += 1) {
      const row = screen.getByTestId(`voting-pair-${n}`);
      expect(row).toHaveAttribute("aria-label", copy.pairLabel(n));
      expect(within(row).getAllByRole("article")).toHaveLength(2);
      expect(within(row).getByRole("button", { name: copy.skipLabel(n) })).toBeEnabled();
    }
    expect(screen.queryByTestId("voting-pair-6")).toBeNull();
    // The pairs' ideas are told apart: "Pair 3, idea 2 of 2".
    expect(screen.getByRole("article", { name: copy.cardLabel(2, 3) })).toBeInTheDocument();
  });

  it("says the question is a what-if: not picking an idea doesn't mean it won't be built", () => {
    renderPage();
    expect(screen.getByText(copy.intro)).toBeInTheDocument();
    expect(copy.intro).toMatch(/doesn't mean it won't be built/);
  });

  it("skips one pair alone, and leaves the other four where they are", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.skipLabel(2) }));

    await waitFor(() => expect(mockSkip).toHaveBeenCalledWith({ pickId: "pick-2" }));
    expect(mockSkip).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText("IDEA-2a")).toBeNull());
    ["IDEA-1a", "IDEA-3a", "IDEA-4a", "IDEA-5a"].forEach(code =>
      expect(screen.getByText(code)).toBeInTheDocument(),
    );
  });

  it("picks in one pair while the others stay live", async () => {
    let settle: () => void = () => undefined;
    mockPick.mockReturnValue({
      unwrap: () => new Promise(resolve => (settle = () => resolve({}))),
    });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.choose("IDEA-4b") }));

    expect(mockPick).toHaveBeenCalledWith({ pickId: "pick-4", opportunityId: "opp-4b" });
    // Pair 4 is held while it saves; pair 5 can be answered at once.
    expect(screen.getByRole("button", { name: copy.skipLabel(4) })).toBeDisabled();
    expect(screen.getByRole("button", { name: copy.choose("IDEA-5a") })).toBeEnabled();
    expect(screen.getByRole("button", { name: copy.skipLabel(5) })).toBeEnabled();
    settle();
    await waitFor(() => expect(screen.queryByText("IDEA-4b")).toBeNull());
  });

  it("says which pair failed, and keeps it", async () => {
    mockSkip.mockReturnValue(rejects());
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.skipLabel(3) }));

    const failure = await screen.findByTestId("voting-failure");
    expect(failure).toHaveTextContent(copy.skipFailed);
    expect(within(screen.getByTestId("voting-pair-3")).getByTestId("voting-failure")).toBe(failure);
    expect(screen.getByText("IDEA-3a")).toBeInTheDocument();
  });

  it("opens an idea in a drawer on the right, keeping the board behind it", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: copy.openIdeaPanelLabel("IDEA-2b") }));

    const drawer = screen.getByRole("dialog");
    expect(within(drawer).getByTestId("idea-view")).toHaveTextContent("OPP-2b");
    expect(within(drawer).getByRole("heading", { name: /IDEA-2b/ })).toBeInTheDocument();
    // No new tab on a board: the idea reads in place.
    expect(screen.queryByRole("link", { name: copy.openIdeaLabel("IDEA-2b") })).toBeNull();
    expect(screen.getByTestId("voting-pair-2")).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("voting-pair-5")).toBeInTheDocument();
  });

  it("shows what the board has while it refills, and the loader only when it is empty", () => {
    mockNext.mockReturnValue(
      query({
        isFetching: true,
        data: { pair: pairsOf(3)[0], pairs: pairsOf(3), answeredToday: 2 },
      }),
    );
    const { unmount } = renderPage();
    expect(screen.getAllByRole("article")).toHaveLength(6);
    expect(screen.queryByTestId("voting-loading")).toBeNull();
    unmount();

    mockNext.mockReturnValue(
      query({ isFetching: true, data: { pair: null, pairs: [], answeredToday: 3 } }),
    );
    renderPage();
    expect(screen.getByTestId("voting-loading")).toBeInTheDocument();
  });

  it("is empty when the server has no pair at all", () => {
    mockNext.mockReturnValue(query({ data: { pair: null, pairs: [], answeredToday: 2 } }));
    renderPage();
    expect(screen.getByTestId("voting-empty")).toHaveTextContent(copy.empty);
  });

  it("shows one pair from a server that only sends `pair`", () => {
    mockNext.mockReturnValue(
      query({ data: { pair: pairsOf(1)[0], answeredToday: 0 } as RoadmapVotingState }),
    );
    renderPage();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });
});
