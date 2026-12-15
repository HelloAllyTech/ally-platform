import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HubNeedsYou } from "@api/productHubNeedsYou";

/** Home's act-first list (revamp R2, canvas board 1): what needs me, quickest first. */
const s = vi.hoisted(() => ({
  answer: vi.fn(),
  choose: vi.fn(),
  review: vi.fn(),
  bugs: { allowed: false, waiting: 0 },
}));

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(s.answer(args)) }),
  ],
}));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubLeaderOptionsQuery: () => ({
    data: {
      people: [
        { userId: 7, name: "Asha Rao", suggested: true, why: null, current: false },
        { userId: 8, name: "Ravi", suggested: false, why: null, current: false },
      ],
    },
  }),
  useChooseHubLeaderMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(s.choose(args)) }),
  ],
  useHubOpportunityActionMutation: () => [vi.fn()],
  useReviewHubPrdSectionMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(s.review(args)) }),
  ],
}));
vi.mock("@api/productHubInterview", () => ({
  useAcceptHubOpportunityMutation: () => [vi.fn()],
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: s.bugs.allowed }),
  useBugsWaitingCount: () => s.bugs.waiting,
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));

const { HomeNeeds, homeNeeds } = await import("../home/HomeNeeds");
const { UNDO_MS } = await import("../components/DecisionCard");

const question = (id: string, heldSince: string | null, recommended?: string) => ({
  id,
  ideaId: `idea-${id}`,
  ideaTitle: `Idea ${id}`,
  heldSince,
  question: {
    text: `Question ${id}?`,
    options: [
      { label: "First" },
      ...(recommended ? [{ label: recommended, recommended: true }] : [{ label: "Second" }]),
    ],
  },
});

const needs = (over: Partial<HubNeedsYou> = {}): HubNeedsYou =>
  ({
    items: [],
    updates: [],
    betDecisions: [],
    leaderDecisions: [],
    ...over,
  }) as unknown as HubNeedsYou;

beforeEach(() => {
  s.answer.mockReset();
  s.choose.mockReset();
  s.bugs = { allowed: false, waiting: 0 };
});
afterEach(() => vi.useRealTimers());

describe("homeNeeds", () => {
  it("opens a question on my own idea in its chat, and one passed to me on its own (12-14)", () => {
    const mine = { ...question("mine", "2026-12-01T00:00:00Z"), owner: { userId: 7, name: "Me" } };
    const theirs = {
      ...question("theirs", "2026-12-02T00:00:00Z"),
      owner: { userId: 9, name: "Asha" },
    };
    const rows = homeNeeds(needs({ items: [mine, theirs] as never }), 0, 7);
    expect(rows.find(r => r.id === "mine")?.to).toBe("/product-hub/ideas/idea-mine");
    expect(rows.find(r => r.id === "theirs")?.to).toMatch(/needs-you\?.*=theirs$/);
  });

  it("puts one-click rows (recommended answers, leader choices) first, oldest first, bugs last", () => {
    const rows = homeNeeds(
      needs({
        items: [
          question("old-open", "2026-12-01T00:00:00Z"),
          question("new-quick", "2026-12-09T00:00:00Z", "Only this week's"),
          question("old-quick", "2026-12-02T00:00:00Z", "Yes"),
        ] as never,
        leaderDecisions: [
          {
            code: "OPP-0001",
            ideaId: "i",
            title: "T",
            text: 'Who leads "T"?',
            since: "2026-11-01T00:00:00Z",
          },
        ] as never,
      }),
      2,
    );
    expect(rows.map(r => r.id)).toEqual([
      "leader-OPP-0001",
      "old-quick",
      "new-quick",
      "old-open",
      "bugs",
    ]);
    expect(rows[1].quick).toBe("Yes");
    // Open goes straight to the item on its own.
    expect(rows[1].to).toBe("/product-hub/needs-you?q=old-quick");
    expect(rows[0].to).toBe("/product-hub/needs-you?d=leader-OPP-0001");
    expect(rows[0]).toMatchObject({
      leader: "OPP-0001",
      kind: "decision",
      quick: null,
      title: "Who leads OPP-0001?",
      meta: "T",
    });
    expect(rows[4]).toMatchObject({ kind: "bug", to: "/product-hub/bugs" });
  });
});

describe("HomeNeeds", () => {
  const draw = (data: HubNeedsYou) =>
    render(
      <MemoryRouter>
        <HomeNeeds data={data} />
      </MemoryRouter>,
    );

  it("draws each row with its tag, line, where it comes from, the one click and Open", () => {
    draw(needs({ items: [question("q", "2026-12-01T00:00:00Z", "Only this week's")] as never }));
    const list = screen.getByTestId("home-needs");
    expect(within(list).getByRole("heading", { name: "Needs you" })).toBeTruthy();
    expect(list.textContent).toContain("Quickest first");
    // 12-14: no "See all": the list already holds every row.
    expect(within(list).queryByRole("link", { name: /See all/ })).toBeNull();
    const row = screen.getByTestId("home-need");
    expect(row.textContent).toContain("Question");
    expect(row.textContent).toContain("Question q?");
    expect(row.textContent).toContain("Idea q");
    expect(within(row).getByRole("button").textContent).toBe("Only this week's · Recommended");
    expect(within(row).getByRole("link", { name: "Open" })).toBeTruthy();
  });

  it("has no one-click button without a recommended answer", () => {
    draw(needs({ items: [question("q", null)] as never }));
    expect(within(screen.getByTestId("home-need")).queryByRole("button")).toBeNull();
  });

  it("sends the recommended answer after the undo window, and Undo keeps it unsent", async () => {
    vi.useFakeTimers();
    draw(
      needs({
        items: [question("a", null, "Yes"), question("b", null, "No")] as never,
      }),
    );
    const [a, b] = screen.getAllByTestId("home-need");
    fireEvent.click(within(a).getByRole("button"));
    fireEvent.click(within(b).getByRole("button"));
    expect(screen.getAllByTestId("decision-answered")).toHaveLength(2);
    fireEvent.click(within(screen.getAllByTestId("decision-answered")[1]).getByRole("button"));
    expect(screen.getAllByTestId("home-need")).toHaveLength(1);
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS + 10);
    });
    expect(s.answer).toHaveBeenCalledTimes(1);
    expect(s.answer).toHaveBeenCalledWith({ questionId: "a", answer: "Yes" });
  });

  it("makes the suggested person the leader in one click, after the undo window", async () => {
    vi.useFakeTimers();
    draw(
      needs({
        leaderDecisions: [
          { code: "OPP-0002", ideaId: "i", title: "T", text: 'Who leads "T"?', since: null },
        ] as never,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Make Asha Rao the leader" }));
    expect(screen.getByTestId("decision-answered").textContent).toContain(
      "Make Asha Rao the leader",
    );
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS + 10);
    });
    expect(s.choose).toHaveBeenCalledWith({ code: "OPP-0002", leaderUserId: 7 });
  });

  it("lists edits to review, accepted in one click, and replies waiting (revamp R7)", async () => {
    vi.useFakeTimers();
    draw(
      needs({
        edits: [
          {
            code: "OPP-0995",
            title: "Funder reports",
            ideaId: "i1",
            section: "users",
            heading: "Users and context",
            baseVersion: 4,
            editedBy: "Kriti",
            proposedAt: "2026-12-01T00:00:00Z",
          },
        ],
        replies: [
          {
            ideaId: "i2",
            ideaTitle: "Trainers",
            noteId: "n1",
            kind: "comment",
            quote: null,
            from: "Sandeep",
            text: "Check the filters.",
            at: "2026-12-02T00:00:00Z",
          },
        ],
      }),
    );
    const [edit, reply] = screen.getAllByTestId("home-need");
    expect(edit.textContent).toContain("The Hub has newer text for Users and context");
    expect(edit.textContent).toContain("OPP-0995 · edited by Kriti");
    expect(reply.textContent).toContain("Sandeep: “Check the filters.”");
    expect(within(reply).getByRole("link", { name: "Reply" }).getAttribute("href")).toBe(
      "/product-hub/needs-you?show=replies",
    );
    fireEvent.click(within(edit).getByRole("button", { name: "Accept edit" }));
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS + 10);
    });
    expect(s.review).toHaveBeenCalledWith({
      code: "OPP-0995",
      key: "users",
      choice: "hub",
      baseVersion: 4,
    });
  });

  it("adds the bugs waiting on a decision for someone who may decide", () => {
    s.bugs = { allowed: true, waiting: 3 };
    draw(needs());
    const row = screen.getByTestId("home-need");
    expect(row.textContent).toContain("3 bugs wait on your decision");
    expect(within(row).getByRole("link", { name: "Open" }).getAttribute("href")).toBe(
      "/product-hub/bugs",
    );
  });

  it("draws nothing when nothing needs me", () => {
    draw(needs());
    expect(screen.queryByTestId("home-needs")).toBeNull();
  });
});
