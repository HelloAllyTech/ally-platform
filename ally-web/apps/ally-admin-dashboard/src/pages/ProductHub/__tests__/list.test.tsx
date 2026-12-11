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

const { RoadmapList, showOpportunities } = await import("../roadmap/RoadmapList");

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

const pickKind = (name: RegExp) => {
  fireEvent.focus(field());
  fireEvent.click(screen.getByRole("option", { name }));
};
const filtersButton = () => screen.getByTestId("hub-list-filters");
const badge = () => screen.queryByTestId("hub-list-filter-count")?.textContent ?? null;
const openFilters = () => {
  fireEvent.click(filtersButton());
  return screen.getByTestId("hub-list-filter-panel");
};
const saved = () => JSON.parse(window.localStorage.getItem("productHub.list.1") ?? "null");

describe("The Roadmap list", () => {
  it("opens on Ideas, Mine on: everything not yet an Opportunity, tagged Idea with its type", () => {
    show();
    expect(screen.getByRole("heading", { name: "Roadmap" })).toBeTruthy();
    expect(field().placeholder).toBe("Ideas");
    expect(screen.getByTestId("hub-list-count").textContent).toBe("3");
    // The idea that became OPP-0995 is listed under Opportunities, not here; closed notes go last.
    expect(titles()).toEqual(["Hindi roleplays", "Reminders", "Dark mode"]);
    expect(tags()).toEqual(["Idea", "Idea", "Idea · Closed"]);
    const rows = screen.getAllByTestId("hub-list-row");
    // The interview's progress is on the idea's page, not in the list.
    expect(rows[0].textContent).not.toMatch(/interview|of 3/i);
    expect(rows[0].textContent).toContain("Feature");
    expect(rows[1].textContent).toContain("Feature · From the old Roadmap");
    // A new chat's note is blue; one from the old Roadmap is grey.
    const tag = (i: number) => within(rows[i]).getByTestId("hub-list-stage").className;
    expect(tag(0)).toContain("bg-primary-100");
    expect(tag(1)).toContain("bg-background-tertiary");
    expect(rows[0].getAttribute("href")).toBe("/product-hub/ideas/i-2");
    // Mine is on by default: the badge says one filter.
    expect(badge()).toBe("1");
    expect(filtersButton().getAttribute("aria-label")).toBe("Filters, 1 on");
    // Showing the list saves nothing until someone picks.
    expect(saved()).toBeNull();
  });

  it("offers two lists, Ideas and Opportunities, each with its count, and no groups", () => {
    show();
    fireEvent.focus(field());
    expect(field().getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("listbox");
    expect(within(menu).queryByRole("group")).toBeNull();
    expect(menu.textContent).not.toMatch(/Yours|Everyone|Mine/);
    expect(
      within(menu)
        .getAllByRole("option")
        .map(o => o.textContent),
    ).toEqual(["Ideas3", "Opportunities3"]);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("lists Opportunities, everyone's, with their tag and who raised them, and remembers it", () => {
    show();
    pickKind(/Opportunities/);
    expect(field().placeholder).toBe("Opportunities");
    expect(titles()).toEqual(["Quiz export", "Offline mode", "Certificates"]);
    expect(tags()).toEqual([
      "OPP-0995 · Needs a leader",
      "OPP-0871 · Led by you",
      "OPP-0142 · Led by Shubham",
    ]);
    const rows = screen.getAllByTestId("hub-list-row");
    expect(within(rows[0]).getByRole("img", { name: "Waiting on you" })).toBeTruthy();
    expect(rows[1].textContent).toContain("Feature · raised by Priya");
    expect(rows[2].textContent).toContain("Bug · raised by Ankita");
    expect(rows[0].getAttribute("href")).toBe("/product-hub/roadmap/OPP-0995");
    expect(saved().kind).toBe("opps");
  });

  it("types to pick a list by name, or to search titles in the list", () => {
    show();
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "opp" } });
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Opportunities3"]);
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().placeholder).toBe("Opportunities");
    expect(field().value).toBe("");

    pickKind(/^Ideas/);
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "hindi" } });
    // No list is called that: both stay offered, and the list is searched.
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(screen.getByText(/No list matches/)).toBeTruthy();
    expect(titles()).toEqual(["Hindi roleplays"]);
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("hindi");
    expect(screen.getByText("in Ideas")).toBeTruthy();
  });

  describe("filters", () => {
    it("offers Ideas their filters: Mine, Waiting on me, status, type", () => {
      show();
      const panel = openFilters();
      expect(within(panel).getByText("Filter ideas")).toBeTruthy();
      expect(within(panel).getByRole("checkbox", { name: /Mine/ })).toHaveProperty("checked", true);
      expect(within(panel).getByRole("checkbox", { name: "Waiting on me" })).toBeTruthy();
      expect(within(panel).getByRole("group", { name: "Status" })).toBeTruthy();
      expect(within(panel).getByRole("group", { name: "Type" })).toBeTruthy();
      // Opportunity-only filters aren't offered for notes.
      expect(within(panel).queryByRole("group", { name: "Stage" })).toBeNull();
      expect(within(panel).queryByRole("group", { name: "Leader" })).toBeNull();

      // Escape closes the filters only, and goes no further (the phone drawer stays open).
      const outer = vi.fn();
      document.addEventListener("keydown", outer);
      fireEvent.keyDown(filtersButton(), { key: "Escape" });
      document.removeEventListener("keydown", outer);
      expect(outer).not.toHaveBeenCalled();
      expect(screen.queryByTestId("hub-list-filter-panel")).toBeNull();
      fireEvent.click(filtersButton());
      fireEvent.click(
        within(screen.getByTestId("hub-list-filter-panel")).getByRole("checkbox", {
          name: "Closed",
        }),
      );
      expect(titles()).toEqual(["Dark mode"]);
      expect(badge()).toBe("2");
      expect(saved().filters.notes).toMatchObject({ mine: true, noteStates: ["closed"] });
    });

    it("offers Opportunities theirs: Stage, Leader, Type, Area, and a Clear that shows all", () => {
      api.feed.current = [
        ...(api.feed.current as Record<string, unknown>[]),
        opp({
          code: "OPP-0004",
          ideaId: "i-rel",
          title: "Shipped import",
          stage: "released",
          imported: true,
          plannedMonth: "2026-06",
          size: "M",
        }),
      ];
      show();
      pickKind(/Opportunities/);
      // By default Released, Not pursuing and Archived are hidden.
      expect(titles()).not.toContain("Shipped import");
      expect(badge()).toBe("2");
      const panel = openFilters();
      for (const g of ["Stage", "Leader", "Type", "Area", "Planned month", "Size"])
        expect(within(panel).getByRole("group", { name: g })).toBeTruthy();
      expect(within(panel).queryByRole("group", { name: "Status" })).toBeNull();
      expect(
        within(within(panel).getByRole("group", { name: "Leader" }))
          .getAllByRole("checkbox")
          .map(x => x.parentElement!.textContent),
      ).toEqual(["Needs a leader", "Led by me", "Shubham"]);

      fireEvent.click(within(panel).getByRole("checkbox", { name: "Needs a leader" }));
      expect(titles()).toEqual(["Quiz export"]);
      expect(badge()).toBe("3");

      fireEvent.click(within(panel).getByRole("button", { name: "Clear" }));
      expect(badge()).toBeNull();
      expect(filtersButton().getAttribute("aria-label")).toBe("Filters");
      // Everything, the released import last.
      expect(titles()).toEqual(["Quiz export", "Offline mode", "Certificates", "Shipped import"]);
    });

    it("shows a note waiting on me from someone else's idea under Waiting on me", () => {
      api.needs.current = {
        items: [
          { ideaId: "i-z", ideaTitle: "Someone's question", owner: { userId: 7, name: "Priya" } },
        ],
        betDecisions: [],
      };
      show();
      // Not mine, so Mine (on by default) leaves it out.
      expect(titles()).not.toContain("Someone's question");
      const panel = openFilters();
      fireEvent.click(within(panel).getByRole("checkbox", { name: /Mine/ }));
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Waiting on me" }));
      expect(titles()).toEqual(["Someone's question"]);
      // It opens Needs you, not their idea.
      expect(screen.getByTestId("hub-list-row").getAttribute("href")).toBe(
        "/product-hub/needs-you",
      );
    });

    it("keeps each list's filters and the list picked for next time", () => {
      const first = show();
      pickKind(/Opportunities/);
      const panel = openFilters();
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Bug" }));
      expect(titles()).toEqual(["Certificates"]);
      first.unmount();
      show();
      expect(field().placeholder).toBe("Opportunities");
      expect(titles()).toEqual(["Certificates"]);
      // Ideas kept their own.
      pickKind(/^Ideas/);
      expect(badge()).toBe("1");
    });

    it("says when filters hide everything, with a way to clear them", () => {
      show();
      const panel = openFilters();
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Waiting on me" }));
      expect(screen.getByText("Nothing matches these filters.")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
      expect(titles()).toHaveLength(3);
    });

    it("ignores a view saved before notes and filters, and starts from the defaults", () => {
      window.localStorage.setItem("productHub.listView.1", "released");
      window.localStorage.setItem("productHub.list.1", "{not json");
      show();
      expect(field().placeholder).toBe("Ideas");
      expect(badge()).toBe("1");
    });
  });

  it("shows Opportunities for an old Roadmap link without overwriting the saved list", () => {
    window.localStorage.setItem("productHub.list.1", JSON.stringify({ kind: "notes" }));
    const before = window.localStorage.getItem("productHub.list.1");
    show();
    act(() => showOpportunities());
    expect(field().placeholder).toBe("Opportunities");
    expect(window.localStorage.getItem("productHub.list.1")).toBe(before);
    // Picking a list is the person's choice again, and is saved.
    pickKind(/^Ideas/);
    expect(field().placeholder).toBe("Ideas");
    expect(saved().kind).toBe("notes");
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
    window.localStorage.setItem(
      "productHub.list.1",
      JSON.stringify({ kind: "opps", filters: { opps: { stages: ["released"] } } }),
    );
    show();
    const title = screen.getByTestId("hub-list-title");
    expect(title.className).toContain("line-clamp-3");
    expect(title.className).not.toContain("truncate");
    expect(title.getAttribute("title")).toBe(long);
    const tag = screen.getByTestId("hub-list-stage");
    expect(tag.textContent).toBe("OPP-0004 · Released");
    expect(tag.className).toContain("bg-background-tertiary");
    expect(tag.parentElement!.className).toContain("flex-wrap");
  });

  it("marks the open row, an Opportunity's interview included", () => {
    window.localStorage.setItem("productHub.list.1", JSON.stringify({ kind: "opps" }));
    show("/product-hub/ideas/i-opp");
    const rows = screen.getAllByTestId("hub-list-row");
    expect(rows[0].getAttribute("aria-current")).toBe("page");
  });

  it("lights a row for a moment when a note becomes an Opportunity", () => {
    vi.useFakeTimers();
    window.localStorage.setItem("productHub.list.1", JSON.stringify({ kind: "opps" }));
    api.ideas.current = [idea({ id: "i-9", state: "in_interview", title: "Digest" })];
    api.feed.current = [];
    const { rerender } = show();
    expect(titles()).toEqual([]);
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

  it("gives an imported Opportunity with no leader no dot", () => {
    // The server says choosing its leader waits on nobody (HP9); a Hub-born one still waits on me.
    api.feed.current = [
      opp({ youChoose: true }),
      opp({ code: "OPP-0601", ideaId: "i-imp", title: "Bulk upload", youChoose: false }),
    ];
    window.localStorage.setItem("productHub.list.1", JSON.stringify({ kind: "opps" }));
    show();
    const rows = screen.getAllByTestId("hub-list-row");
    const row = (title: string) => rows.find(r => r.textContent?.includes(title))!;
    expect(
      within(row("Quiz export")).queryByRole("img", { name: "Waiting on you" }),
    ).not.toBeNull();
    expect(within(row("Bulk upload")).queryByRole("img", { name: "Waiting on you" })).toBeNull();
    expect(within(row("Bulk upload")).getByTestId("hub-list-stage").textContent).toBe(
      "OPP-0601 · Needs a leader",
    );
  });

  describe("order (chunk 10d): active by latest activity, then finished", () => {
    it("puts a just-captured idea first in Ideas", () => {
      api.ideas.current = [
        idea({ id: "i-2", state: "in_interview", title: "Hindi roleplays" }),
        idea({ id: "i-new", title: "Just captured", activityAt: "2026-12-09T10:00:00Z" }),
      ];
      api.needs.current = { items: [], betDecisions: [] };
      show();
      expect(titles()).toEqual(["Just captured", "Hindi roleplays"]);
    });

    it("keeps a waiting row's dot without jumping the order", () => {
      api.feed.current = [
        opp({
          code: "OPP-0001",
          ideaId: "i-a",
          title: "Newest",
          activityAt: "2026-12-09T10:00:00Z",
        }),
        opp({ youChoose: true, activityAt: "2026-12-01T00:00:00Z" }),
      ];
      window.localStorage.setItem("productHub.list.1", JSON.stringify({ kind: "opps" }));
      show();
      expect(titles()).toEqual(["Newest", "Quiz export"]);
      expect(screen.getAllByRole("img", { name: "Waiting on you" })).toHaveLength(1);
    });

    it("sorts a released import below every active row, however recent", () => {
      api.feed.current = [
        opp({
          code: "OPP-0004",
          ideaId: "i-rel",
          title: "Shipped import",
          stage: "released",
          imported: true,
          activityAt: "2026-12-09T12:00:00Z",
        }),
        opp({
          code: "OPP-0002",
          ideaId: "i-old",
          title: "Old active",
          activityAt: "2026-01-01T00:00:00Z",
        }),
      ];
      window.localStorage.setItem(
        "productHub.list.1",
        JSON.stringify({ kind: "opps", filters: { opps: {} } }),
      );
      show();
      expect(titles()).toEqual(["Old active", "Shipped import"]);
    });

    it("moves an older idea up when it gets an answer", () => {
      api.ideas.current = [
        idea({ id: "i-a", title: "Newer idea", activityAt: "2026-12-05T00:00:00Z" }),
        idea({
          id: "i-b",
          state: "in_interview",
          title: "Older idea",
          activityAt: "2026-11-01T00:00:00Z",
        }),
      ];
      const { unmount } = show();
      expect(titles()).toEqual(["Newer idea", "Older idea"]);
      unmount();
      // Its interview just took an answer: the list reads the idea's new activity time.
      api.ideas.current = [
        api.ideas.current[0],
        { ...(api.ideas.current[1] as object), activityAt: "2026-12-09T11:00:00Z" },
      ];
      show();
      expect(titles()).toEqual(["Older idea", "Newer idea"]);
    });
  });
});
