import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The left panel's one list under "Roadmap" (boards HubOppInList, HubListAll, HubOppPasses). */
const api = vi.hoisted(() => ({
  ideas: { current: [] as unknown[] },
  feed: { current: [] as unknown[] },
  pieces: { current: [] as unknown[] },
  needs: { current: { items: [] as unknown[], betDecisions: [] as unknown[] } },
  me: { current: 1 as number | null },
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeasQuery: () => ({ data: api.ideas.current, isError: false, refetch: vi.fn() }),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubRoadmapQuery: () => ({
    data: { items: api.feed.current },
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@api/productHubPieces", () => ({
  useGetHubPieceSummariesQuery: () => ({ data: api.pieces.current }),
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({ data: api.needs.current }),
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "?", userId: api.me.current }),
}));

const { RoadmapList } = await import("../roadmap/RoadmapList");

const idea = (over: Record<string, unknown> = {}) => ({
  id: "i-1",
  state: "not_started",
  title: "Dark mode",
  type: { id: "t", key: "feature", name: "Feature" },
  area: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...over,
});
const opp = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0995",
  ideaId: "i-opp",
  title: "Quiz export",
  type: "Improvement",
  area: "Courses",
  status: "needs_leader",
  leader: null,
  owner: { userId: 1, name: "Gopi" },
  youChoose: false,
  pieces: { locked: 1, needed: 1 },
  becameAt: "2026-12-09T00:00:00Z",
  updatedAt: "2026-12-09T00:00:00Z",
  ...over,
});

const show = (path = "/product-hub") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <RoadmapList />
    </MemoryRouter>,
  );
const field = () => screen.getByTestId("hub-list-field") as HTMLInputElement;
const titles = () =>
  screen.queryAllByTestId("hub-list-row").map(r => r.querySelector("[title]")?.textContent);
const tags = () => screen.queryAllByTestId("hub-list-stage").map(t => t.textContent);

beforeEach(() => {
  window.localStorage.clear();
  api.me.current = 1;
  api.ideas.current = [
    idea({ id: "i-opp", state: "opportunity", title: "Quiz export" }),
    idea({ id: "i-2", state: "in_interview", title: "Hindi roleplays" }),
    idea({ id: "i-3", title: "Dark mode", state: "closed" }),
    idea({ id: "i-4", title: "Reminders", fromOldRoadmap: { code: "FP-1" } }),
  ];
  api.pieces.current = [{ ideaId: "i-2", locked: 1, needed: 3, pinned: 3 }];
  api.feed.current = [
    opp({ youChoose: true }),
    opp({
      code: "OPP-0871",
      ideaId: "i-x",
      title: "Offline mode",
      type: "Feature",
      area: "Mobile",
      status: "led",
      leader: { userId: 1, name: "Gopi" },
      owner: { userId: 7, name: "Priya" },
    }),
    opp({
      code: "OPP-0142",
      ideaId: "i-y",
      title: "Certificates",
      type: "Bug",
      status: "led",
      leader: { userId: 5, name: "Shubham" },
      owner: { userId: 6, name: "Ankita" },
    }),
  ];
  api.needs.current = { items: [], betDecisions: [] };
});

describe("The Roadmap list", () => {
  it("opens on Mine: my ideas at every stage and what I lead, one row style", () => {
    show();
    expect(screen.getByRole("heading", { name: "Roadmap" })).toBeTruthy();
    expect(field().placeholder).toBe("Mine");
    expect(screen.getByTestId("hub-list-count").textContent).toBe("5");
    expect(titles()).toEqual([
      "Quiz export",
      "Offline mode",
      "Hindi roleplays",
      "Reminders",
      "Dark mode",
    ]);
    expect(tags()).toEqual([
      "OPP-0995 · Needs a leader",
      "OPP-0871 · Led by you",
      "In interview · 1 of 3",
      "Not started",
      "Closed",
    ]);
    // A red dot where something waits on me: here, choosing a leader.
    const rows = screen.getAllByTestId("hub-list-row");
    expect(within(rows[0]).getByRole("img", { name: "Waiting on you" })).toBeTruthy();
    expect(within(rows[1]).queryByRole("img", { name: "Waiting on you" })).toBeNull();
    // Someone else's idea I lead says whose it was.
    expect(rows[1].textContent).toContain("Feature · raised by Priya");
    expect(rows[3].textContent).toContain("Feature · From the old Roadmap");
    // An Opportunity opens the Opportunity; anything else, the interview.
    expect(rows[0].getAttribute("href")).toBe("/product-hub/roadmap/OPP-0995");
    expect(rows[2].getAttribute("href")).toBe("/product-hub/ideas/i-2");
  });

  it("opens a menu of views, in two groups with counts, from the field", () => {
    show();
    fireEvent.focus(field());
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(field().placeholder).toBe("Type to search, or pick a view");
    const menu = screen.getByRole("listbox");
    expect(within(menu).getByRole("group", { name: "Yours" })).toBeTruthy();
    expect(within(menu).getByRole("group", { name: "Everyone" })).toBeTruthy();
    expect(
      within(menu)
        .getAllByRole("option")
        .map(o => o.textContent),
    ).toEqual([
      "Mine5",
      "Waiting on you1",
      "Led by me1",
      "All Opportunities3",
      "Needs a leader1",
      "To build3",
      "Building0",
      "Released0",
      "Not pursuing0",
      "Archived0",
      "Closed1",
    ]);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("shows Everyone's Opportunities with who raised them and their area, never others' ideas", () => {
    show();
    fireEvent.focus(field());
    fireEvent.click(screen.getByRole("option", { name: /All Opportunities/ }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field().placeholder).toBe("All Opportunities");
    expect(titles()).toEqual(["Quiz export", "Offline mode", "Certificates"]);
    expect(tags()).toEqual([
      "OPP-0995 · Needs a leader",
      "OPP-0871 · Led by you",
      "OPP-0142 · Led by Shubham",
    ]);
    expect(screen.getAllByTestId("hub-list-row")[2].textContent).toContain(
      "Bug · Ankita · Courses",
    );
    // Remembered for me, next time.
    expect(window.localStorage.getItem("productHub.listView.1")).toBe("all");

    fireEvent.focus(field());
    fireEvent.click(screen.getByRole("option", { name: /Needs a leader/ }));
    expect(titles()).toEqual(["Quiz export"]);
  });

  it("types to narrow the menu to a view, or to search titles in the view", () => {
    show();
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "le" } });
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
      "Led by me1",
      "Needs a leader1",
      "Released0",
    ]);
    fireEvent.keyDown(field(), { key: "Enter" });
    // Typing a view's name finds the view; the text goes.
    expect(field().placeholder).toBe("Led by me");
    expect(field().value).toBe("");
    expect(titles()).toEqual(["Offline mode"]);

    fireEvent.focus(field());
    fireEvent.click(screen.getByRole("option", { name: /^Mine/ }));
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "hindi" } });
    // No view is called that: the menu stays whole, and the list is searched.
    expect(screen.getAllByRole("option")).toHaveLength(11);
    expect(screen.getByText(/No view matches/)).toBeTruthy();
    expect(titles()).toEqual(["Hindi roleplays"]);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("hindi");
    expect(screen.getByText("in Mine")).toBeTruthy();
    // Clearing the text shows the view's name again.
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().placeholder).toBe("Mine");
    expect(titles()).toHaveLength(5);
  });

  it("keeps Closed to my own ideas, and Waiting on you to what waits on me", () => {
    api.needs.current = {
      items: [
        { ideaId: "i-z", ideaTitle: "Someone's question", owner: { userId: 7, name: "Priya" } },
      ],
      betDecisions: [],
    };
    window.localStorage.setItem("productHub.listView.1", "closed");
    const { unmount } = show();
    expect(titles()).toEqual(["Dark mode"]);
    unmount();
    window.localStorage.setItem("productHub.listView.1", "waiting");
    show();
    expect(titles()).toEqual(["Quiz export", "Someone's question"]);
    // A question on someone else's idea opens Needs you, not their idea.
    expect(screen.getAllByTestId("hub-list-row")[1].getAttribute("href")).toBe(
      "/product-hub/needs-you",
    );
  });

  it("gives an imported Opportunity with no leader no dot and keeps it out of Waiting on you", () => {
    // The server says choosing its leader waits on nobody (HP9); a Hub-born one still waits on me.
    api.ideas.current = [
      idea({ id: "i-opp", state: "opportunity", title: "Quiz export" }),
      idea({
        id: "i-imp",
        state: "opportunity",
        title: "Bulk upload",
        fromOldRoadmap: { code: "OPP-0601" },
      }),
    ];
    api.feed.current = [
      opp({ youChoose: true }),
      opp({ code: "OPP-0601", ideaId: "i-imp", title: "Bulk upload", youChoose: false }),
    ];
    const { unmount } = show();
    const rows = screen.getAllByTestId("hub-list-row");
    const row = (title: string) => rows.find(r => r.textContent?.includes(title))!;
    expect(
      within(row("Quiz export")).queryByRole("img", { name: "Waiting on you" }),
    ).not.toBeNull();
    expect(within(row("Bulk upload")).queryByRole("img", { name: "Waiting on you" })).toBeNull();
    // Still an Opportunity that needs a leader, in Mine and under Needs a leader.
    expect(within(row("Bulk upload")).getByTestId("hub-list-stage").textContent).toBe(
      "OPP-0601 · Needs a leader",
    );
    unmount();
    window.localStorage.setItem("productHub.listView.1", "waiting");
    const second = show();
    expect(titles()).toEqual(["Quiz export"]);
    second.unmount();
    window.localStorage.setItem("productHub.listView.1", "needsLeader");
    show();
    expect(titles()).toEqual(["Quiz export", "Bulk upload"]);
  });

  it("wraps a long title to three lines, and tags a released import in grey", () => {
    // Chunk 10d: titles wrap instead of cutting off; the tag and meta sit on their own line.
    const long =
      "Ship coaching rubric presets for the most common competencies so managers stop hand-building the same rubric for every scenario they run";
    api.ideas.current = [
      idea({
        id: "i-rel",
        state: "opportunity",
        title: long,
        fromOldRoadmap: { code: "OPP-0004" },
      }),
    ];
    api.feed.current = [
      opp({
        code: "OPP-0004",
        ideaId: "i-rel",
        title: long,
        status: "settled",
        stage: "released",
        imported: true,
      }),
    ];
    window.localStorage.setItem("productHub.listView.1", "released");
    show();
    const title = screen.getByTestId("hub-list-title");
    expect(title.className).toContain("line-clamp-3");
    expect(title.className).not.toContain("truncate");
    expect(title.getAttribute("title")).toBe(long);
    const tag = screen.getByTestId("hub-list-stage");
    expect(tag.textContent).toBe("OPP-0004 · Released");
    expect(tag.className).toContain("bg-[#e0e0e0]");
    expect(tag.parentElement!.className).toContain("flex-wrap");
  });

  it("marks the open row, an Opportunity's interview included", () => {
    show("/product-hub/ideas/i-opp");
    const rows = screen.getAllByTestId("hub-list-row");
    expect(rows[0].getAttribute("aria-current")).toBe("page");
  });

  it("updates a row in place, lit for a moment, when an idea becomes an Opportunity", () => {
    vi.useFakeTimers();
    api.ideas.current = [idea({ id: "i-9", state: "in_interview", title: "Digest" })];
    api.feed.current = [];
    const { rerender } = show();
    expect(tags()).toEqual(["In interview"]);
    api.ideas.current = [idea({ id: "i-9", state: "opportunity", title: "Digest" })];
    api.feed.current = [opp({ code: "OPP-0994", ideaId: "i-9", title: "Digest", youChoose: true })];
    rerender(
      <MemoryRouter initialEntries={["/product-hub"]}>
        <RoadmapList />
      </MemoryRouter>,
    );
    expect(tags()).toEqual(["OPP-0994 · Needs a leader"]);
    expect(screen.getByTestId("hub-list-row").getAttribute("data-flash")).toBe("true");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId("hub-list-row").getAttribute("data-flash")).toBeNull();
    vi.useRealTimers();
  });
  describe("order (chunk 10d): active by latest activity, then finished", () => {
    it("puts a just-captured idea first in Mine, above every Opportunity", () => {
      api.ideas.current = [
        idea({
          id: "i-new",
          title: "Just captured",
          createdAt: "2026-12-09T10:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
          activityAt: "2026-12-09T10:00:00Z",
        }),
        idea({ id: "i-opp", state: "opportunity", title: "Quiz export" }),
      ];
      api.feed.current = [opp({ youChoose: true, activityAt: "2026-12-09T09:00:00Z" })];
      show();
      expect(titles()[0]).toBe("Just captured");
      // The waiting row keeps its dot, but doesn't jump the order.
      expect(titles()[1]).toBe("Quiz export");
      expect(screen.getAllByRole("img", { name: /waiting/i })).toHaveLength(1);
    });

    it("sorts a released import below every active row, however recent", () => {
      api.ideas.current = [
        idea({ id: "i-old", title: "Old idea", activityAt: "2026-01-01T00:00:00Z" }),
        idea({ id: "i-rel", state: "opportunity", title: "Shipped import" }),
      ];
      api.feed.current = [
        opp({
          code: "OPP-0004",
          ideaId: "i-rel",
          title: "Shipped import",
          stage: "released",
          imported: true,
          activityAt: "2026-12-09T12:00:00Z",
        }),
      ];
      show();
      expect(titles()).toEqual(["Old idea", "Shipped import"]);
    });

    it("moves an older idea up when it gets an answer", () => {
      api.ideas.current = [
        idea({
          id: "i-a",
          title: "Newer idea",
          createdAt: "2026-12-05T00:00:00Z",
          activityAt: "2026-12-05T00:00:00Z",
        }),
        idea({
          id: "i-b",
          state: "in_interview",
          title: "Older idea",
          createdAt: "2026-11-01T00:00:00Z",
          activityAt: "2026-11-01T00:00:00Z",
        }),
      ];
      api.feed.current = [];
      const { unmount } = show();
      expect(titles()).toEqual(["Newer idea", "Older idea"]);
      unmount();
      // Its interview just took an answer: the list reads the idea's new activity time.
      api.ideas.current = [
        api.ideas.current[0],
        { ...api.ideas.current[1], activityAt: "2026-12-09T11:00:00Z" },
      ];
      show();
      expect(titles()).toEqual(["Older idea", "Newer idea"]);
    });
  });
});
