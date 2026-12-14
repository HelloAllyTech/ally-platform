import { describe, expect, it } from "vitest";

import type { StaffTodo } from "@api";

import {
  DEFAULT_FILTERS,
  addTags,
  collectTags,
  dueGroupOf,
  filterTodos,
  formatShortDay,
  groupOpenTodos,
  hasActiveFilters,
  normalizeTag,
  subtaskProgress,
  taskAddress,
  toIsoDay,
} from "../todoListView";

const todo = (over: Partial<StaffTodo> = {}): StaffTodo => ({
  id: "t1",
  title: "Task",
  status: "todo",
  ownerId: 7,
  ownerName: "Zed",
  dueOn: null,
  doneAt: null,
  tags: [],
  notes: null,
  subtasks: [],
  createdById: 7,
  createdByName: "Zed",
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});

describe("filterTodos", () => {
  const mine = todo({ id: "mine", ownerId: 7, tags: ["ops"] });
  const amys = todo({ id: "amy", ownerId: 9, status: "blocked" });
  const nobody = todo({ id: "nobody", ownerId: null, tags: ["ops"], status: "in_progress" });
  const all = [mine, amys, nobody];
  const ids = (list: StaffTodo[]) => list.map(t => t.id);

  it("opens on my own tasks", () => {
    expect(ids(filterTodos(all, DEFAULT_FILTERS, 7))).toEqual(["mine"]);
  });

  it("shows everyone's, the unassigned ones, or one person's", () => {
    expect(ids(filterTodos(all, { ...DEFAULT_FILTERS, owner: "all" }, 7))).toEqual([
      "mine",
      "amy",
      "nobody",
    ]);
    expect(ids(filterTodos(all, { ...DEFAULT_FILTERS, owner: "unassigned" }, 7))).toEqual([
      "nobody",
    ]);
    expect(ids(filterTodos(all, { ...DEFAULT_FILTERS, owner: "9" }, 7))).toEqual(["amy"]);
  });

  it("narrows by tag and by status", () => {
    const everyone = { ...DEFAULT_FILTERS, owner: "all" };
    expect(ids(filterTodos(all, { ...everyone, tag: "ops" }, 7))).toEqual(["mine", "nobody"]);
    expect(ids(filterTodos(all, { ...everyone, status: "blocked" }, 7))).toEqual(["amy"]);
  });

  it("counts a filter as active only when it differs from where the page opens", () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, owner: "all" })).toBe(true);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, tag: "ops" })).toBe(true);
  });
});

describe("grouping by due date", () => {
  const today = "2026-12-14";

  it("puts each task in Overdue, Due today, Upcoming or No due date", () => {
    expect(dueGroupOf("2026-12-13", today)).toBe("overdue");
    expect(dueGroupOf("2026-12-14", today)).toBe("today");
    expect(dueGroupOf("2027-01-02", today)).toBe("upcoming");
    expect(dueGroupOf(null, today)).toBe("someday");
  });

  it("keeps the server's order inside a group and drops empty groups", () => {
    const groups = groupOpenTodos(
      [
        todo({ id: "a", dueOn: "2026-12-01" }),
        todo({ id: "b", dueOn: "2026-12-10" }),
        todo({ id: "c", dueOn: "2026-12-20" }),
        todo({ id: "d", dueOn: null }),
      ],
      today,
    );
    expect(groups.map(g => [g.key, g.todos.map(t => t.id)])).toEqual([
      ["overdue", ["a", "b"]],
      ["upcoming", ["c"]],
      ["someday", ["d"]],
    ]);
  });
});

describe("tags", () => {
  it("normalises a tag the way the server stores it", () => {
    expect(normalizeTag("  #Q1 Plan ")).toBe("q1-plan");
  });

  it("adds one or several comma-separated tags, skipping repeats and blanks", () => {
    expect(addTags(["ops"], "Board, ops,  , #web")).toEqual(["ops", "board", "web"]);
  });

  it("lists the tags in use A to Z, once each", () => {
    expect(collectTags([todo({ tags: ["web", "ops"] }), todo({ tags: ["ops", "board"] })])).toEqual(
      ["board", "ops", "web"],
    );
  });
});

describe("taskAddress", () => {
  it("gives a task its own address under /todo", () => {
    expect(taskAddress("https://admin.example.test", "3f1c-9a")).toBe(
      "https://admin.example.test/todo/3f1c-9a",
    );
  });
});

describe("dates", () => {
  it("formats a calendar date without shifting it a day", () => {
    const now = new Date(2026, 11, 14);
    expect(formatShortDay("2026-12-03", now)).toBe("3 Dec");
    expect(formatShortDay("2027-01-05", now)).toBe("5 Jan 2027");
  });

  it("gives today's date in local time", () => {
    expect(toIsoDay(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });
});

it("counts done sub-tasks", () => {
  expect(
    subtaskProgress(
      todo({
        subtasks: [
          { id: "1", title: "a", done: true },
          { id: "2", title: "b", done: false },
        ],
      }),
    ),
  ).toEqual({ done: 1, total: 2 });
});
