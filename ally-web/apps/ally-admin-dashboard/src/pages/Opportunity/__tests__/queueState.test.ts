import { describe, expect, it } from "vitest";

import { en } from "@constants";

import {
  DEFAULT_VIEWS,
  DEFAULT_VIEW_IDS,
  activeFilterCount,
  decodeQueueState,
  defaultSortFor,
  effectiveFilters,
  encodeQueueState,
  filterChips,
  filtersToParams,
  orderViews,
  paramsToFilters,
  queueSignature,
  readView,
  removeChip,
  savedViewPayload,
  stateFromSavedView,
  toItemsQuery,
} from "../utils/queueState";

describe("the default views", () => {
  it("are To build, Building, Released, Not pursuing, Archived, All, then My To Do — no Needs you tab", () => {
    expect(DEFAULT_VIEW_IDS).toEqual([
      "todo",
      "building",
      "released",
      "declined",
      "archived",
      "all",
      "my-todo",
    ]);
    expect(en.roadmapV2.views.todo).toBe("To build");
    expect(en.roadmapV2.views["my-todo"]).toBe("My To Do");
    expect(DEFAULT_VIEW_IDS.map(id => en.roadmapV2.views[id])).not.toContain("Needs you");
  });

  it("split every idea into exactly one stage view, and All has no filter", () => {
    expect(DEFAULT_VIEWS.all.filters).toEqual({});
    // US-01: Before building (id todo) holds Drafted, Planning and Planned.
    expect(DEFAULT_VIEWS.todo.filters).toEqual({ stage: ["drafted", "planning", "planned"] });
    expect(DEFAULT_VIEWS.building.filters).toEqual({ stage: ["building"] });
    expect(DEFAULT_VIEWS.released.filters).toEqual({ stage: ["released"] });
    expect(DEFAULT_VIEWS.declined.filters).toEqual({ stage: ["not_pursuing"] });
  });

  it("My To Do is the ideas I lead that are still in play, never Released, Not pursuing or Archived", () => {
    expect(DEFAULT_VIEWS["my-todo"].filters).toEqual({
      ledByMe: true,
      stage: ["drafted", "planning", "planned", "building"],
    });
    const stages = DEFAULT_VIEWS["my-todo"].filters.stage ?? [];
    for (const out of ["released", "not_pursuing", "archived"]) expect(stages).not.toContain(out);
    // It is an ordinary default view: a link, a remembered view and the API query all read it.
    expect(readView("my-todo")).toEqual({ view: "my-todo", filters: {} });
    expect(toItemsQuery({ view: "my-todo", filters: {} })).toMatchObject({
      view: "all",
      ledByMe: "1",
      stage: "building,drafted,planned,planning",
      sort: "rank",
    });
  });

  it("My To Do keeps its lead and stages under whatever the person adds", () => {
    expect(
      effectiveFilters({ view: "my-todo", filters: { goal: ["g1"], stage: ["released"] } }),
    ).toEqual({
      goal: ["g1"],
      ledByMe: true,
      stage: ["drafted", "planning", "planned", "building"],
    });
  });

  it("each open on the sort that fits it", () => {
    expect(DEFAULT_VIEWS.all.sort).toBe("rank");
    expect(DEFAULT_VIEWS.todo.sort).toBe("rank");
    expect(DEFAULT_VIEWS.building.sort).toBe("activity");
    expect(DEFAULT_VIEWS.released.sort).toBe("stageNewest");
    expect(DEFAULT_VIEWS.declined.sort).toBe("stageNewest");
    expect(defaultSortFor("saved")).toBe("rank");
  });

  it("put the view's own filters under the person's, so a stage can't be filtered away", () => {
    expect(
      effectiveFilters({ view: "todo", filters: { goal: ["g1"], stage: ["shipped"] } }),
    ).toEqual({
      goal: ["g1"],
      stage: ["drafted", "planning", "planned"],
    });
    expect(effectiveFilters({ view: "all", filters: { stage: ["shipped"] } })).toEqual({
      stage: ["shipped"],
    });
  });
});

describe("tab order", () => {
  it("applies a saved order to default and saved tabs, drops gone ones and appends new ones", () => {
    const tabs = ["todo", "building", "released", "declined", "my-view", "all"];
    expect(orderViews(tabs, ["my-view", "declined"])).toEqual([
      "my-view",
      "declined",
      "todo",
      "building",
      "released",
      "all",
    ]);
    // A deleted view's id in the saved order is dropped; duplicates and junk are ignored.
    expect(orderViews(["todo", "all"], ["gone", "todo", "todo", "nope"])).toEqual(["todo", "all"]);
    expect(orderViews(tabs, undefined)).toEqual(tabs);
  });

  it("keeps All last, wherever an older saved order put it", () => {
    const tabs = ["todo", "building", "all"];
    expect(orderViews(tabs, ["all", "building", "todo"])).toEqual(["building", "todo", "all"]);
  });

  it("closes the row with All and then My To Do, wherever a saved order put them", () => {
    const tabs = ["todo", "building", "my-view", "all", "my-todo"];
    expect(orderViews(tabs, ["my-todo", "all", "my-view", "todo"])).toEqual([
      "my-view",
      "todo",
      "building",
      "all",
      "my-todo",
    ]);
    // A saved order that never heard of My To Do still gets it, last.
    expect(orderViews(tabs, ["building", "todo", "all"])).toEqual([
      "building",
      "todo",
      "my-view",
      "all",
      "my-todo",
    ]);
  });

  it("drops a saved Needs you from an order made while that tab existed", () => {
    const tabs = ["todo", "my-view", "all"];
    expect(orderViews(tabs, ["needs-you", "my-view", "all"])).toEqual(["my-view", "todo", "all"]);
  });
});

describe("filter encoding", () => {
  it("uses the contract's params: lists comma-joined, flags 1, sorted and deduped", () => {
    expect(
      filtersToParams({
        stage: ["planning", "building", "planning"],
        openQuestion: true,
        votedByMe: false,
        month: "2026-12",
        q: "  hindi ",
      }),
    ).toEqual({ q: "hindi", stage: "building,planning", openQuestion: "1", month: "2026-12" });
  });

  it("round-trips through the URL", () => {
    const filters = { author: ["4", "12"], openQuestion: true, review: ["pending"] };
    const params = new URLSearchParams(filtersToParams(filters));
    expect(paramsToFilters(params)).toEqual({
      author: ["12", "4"],
      openQuestion: true,
      review: ["pending"],
    });
  });

  it("drops a malformed month instead of sending it", () => {
    expect(filtersToParams({ month: "December" })).toEqual({});
  });

  it("counts and chips each value, and removes one chip at a time", () => {
    const filters = { stage: ["planning", "building"], openQuestion: true };
    expect(activeFilterCount(filters)).toBe(3);
    const chips = filterChips(filters);
    expect(chips).toEqual([
      { key: "stage", value: "building" },
      { key: "stage", value: "planning" },
      { key: "openQuestion" },
    ]);
    expect(removeChip(filters, chips[0])).toEqual({ stage: ["planning"], openQuestion: true });
    expect(removeChip(filters, chips[2])).toEqual({ stage: ["building", "planning"] });
  });
});

describe("URL state", () => {
  it("opens on All with nothing in the URL", () => {
    expect(decodeQueueState(new URLSearchParams())).toEqual({
      view: "all",
      filters: {},
    });
  });

  it("opens on each default view by its id", () => {
    for (const id of DEFAULT_VIEW_IDS) {
      expect(decodeQueueState(new URLSearchParams(`view=${id}`)).view).toBe(id);
    }
  });

  it("reads the old views as the view and filters they fall under now", () => {
    expect(readView("to-triage")).toEqual({ view: "todo", filters: {} });
    expect(readView("leading")).toEqual({ view: "all", filters: { ledByMe: true } });
    // Old Needs you and For you links keep working: All, with the Needs you filter on.
    for (const old of ["needs-you", "for-you"]) {
      expect(readView(old)).toEqual({ view: "all", filters: { needsYou: true } });
      expect(decodeQueueState(new URLSearchParams(`view=${old}`))).toEqual({
        view: "all",
        filters: { needsYou: true },
      });
    }
    expect(readView("nonsense")).toBeNull();
    const state = decodeQueueState(new URLSearchParams("view=leading&goal=g1"));
    expect(state.view).toBe("all");
    expect(state.filters).toEqual({ ledByMe: true, goal: ["g1"] });
  });

  it("round-trips view, filters, sort, saved view and the open idea", () => {
    const state = {
      view: "all" as const,
      filters: { stage: ["shipped"], votedByMe: true },
      sort: "votes" as const,
      savedViewId: "v1",
      open: "OPP-0388",
    };
    const encoded = encodeQueueState(state);
    expect(encoded.toString()).toBe(
      "view=all&stage=shipped&votedByMe=1&sort=votes&sv=v1&open=IDEA-0388",
    );
    expect(decodeQueueState(encoded)).toEqual(state);
  });

  it("omits the view's default sort from the URL", () => {
    expect(encodeQueueState({ view: "all", filters: {}, sort: "rank" }).toString()).toBe(
      "view=all",
    );
    expect(
      encodeQueueState({
        view: "released",
        filters: {},
        sort: "stageNewest",
      }).toString(),
    ).toBe("view=released");
  });
});

describe("toItemsQuery", () => {
  it("is always the one list: the view's own filters go in as filters", () => {
    expect(toItemsQuery({ view: "todo", filters: {} })).toEqual({
      view: "all",
      stage: "drafted,planned,planning",
      sort: "rank",
    });
    expect(toItemsQuery({ view: "released", filters: {} })).toMatchObject({
      view: "all",
      stage: "released",
      sort: "stageNewest",
    });
  });

  it("sends the filters, the sort in force and the cursor", () => {
    expect(toItemsQuery({ view: "all", filters: { goal: ["g1"], needsYou: true } }, "c2")).toEqual({
      view: "all",
      goal: "g1",
      needsYou: "1",
      // All leaves archived cards out: every live stage, never Archived.
      stage: "building,drafted,not_pursuing,planned,planning,released",
      sort: "rank",
      cursor: "c2",
    });
    // A person's own stage filter on All is what they asked for, Archived included if picked.
    expect(toItemsQuery({ view: "all", filters: { stage: ["archived"] } }).stage).toBe("archived");
    expect(toItemsQuery({ view: "archived", filters: {} }).stage).toBe("archived");
    expect(toItemsQuery({ view: "building", filters: {}, sort: "votes" }).sort).toBe("votes");
  });
});

describe("saved views", () => {
  it("stores the contract's params plus view and sort, and reads them back as its own list", () => {
    const payload = savedViewPayload({
      view: "all",
      filters: { stage: ["shipped"] },
      sort: "newest",
    });
    expect(payload).toEqual({ view: "all", stage: "shipped", sort: "newest" });
    expect(stateFromSavedView(payload, "v9")).toEqual({
      view: "all",
      filters: { stage: ["shipped"] },
      sort: "newest",
      savedViewId: "v9",
      open: undefined,
    });
  });

  it("saved from a default view, keeps that view's own filters in the saved view", () => {
    const payload = savedViewPayload({
      view: "todo",
      filters: { goal: ["g1"] },
    });
    expect(payload).toEqual({ view: "all", stage: "drafted,planned,planning", goal: "g1" });
  });

  it("reads an old saved view's For you / Leading / To triage as the filters they mean", () => {
    expect(stateFromSavedView({ view: "to-triage" }, "v1").filters).toEqual({
      stage: ["drafted", "planned", "planning"],
    });
    expect(stateFromSavedView({ view: "leading" }, "v2").filters).toEqual({
      ledByMe: true,
    });
    // An old For you view keeps meaning "waits on me", as a filter on All.
    expect(stateFromSavedView({ view: "for-you" }, "v3")).toMatchObject({
      view: "all",
      filters: { needsYou: true },
    });
    // A payload naming no view is an All view, not Needs you.
    expect(stateFromSavedView({ goal: "g1" }, "v4").filters).toEqual({ goal: ["g1"] });
  });

  it("compares filters regardless of order", () => {
    expect(queueSignature({ stage: ["a", "b"] }, "rank")).toBe(
      queueSignature({ stage: ["b", "a"] }, "rank"),
    );
    expect(queueSignature({ stage: ["a"] }, "rank")).not.toBe(
      queueSignature({ stage: ["a"] }, "votes"),
    );
  });
});
