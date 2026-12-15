import type { StaffTodo, StaffTodoStatus } from "@api";
import { ROUTES } from "@constants";

/**
 * The To-do list's view logic, kept out of the components so it can be tested on its own:
 * filtering, grouping by due date, the tags in use, tags typed with commas, and a task's own
 * address.
 */

/** "mine", "all", "unassigned", or a user id as a string (a dropdown's value). */
export type OwnerFilter = string;
/** "all" or one tag. */
export type TagFilter = string;
/** "any" or one open status (done tasks have their own view). */
export type StatusFilter = "any" | Exclude<StaffTodoStatus, "done">;

export interface TodoFilters {
  owner: OwnerFilter;
  tag: TagFilter;
  status: StatusFilter;
}

/** Where the page opens: your own open tasks. */
export const DEFAULT_FILTERS: TodoFilters = { owner: "mine", tag: "all", status: "any" };

export const hasActiveFilters = (filters: TodoFilters): boolean =>
  filters.owner !== DEFAULT_FILTERS.owner ||
  filters.tag !== DEFAULT_FILTERS.tag ||
  filters.status !== DEFAULT_FILTERS.status;

export const filterTodos = (
  todos: StaffTodo[],
  filters: TodoFilters,
  meId: number | null,
): StaffTodo[] =>
  todos.filter(todo => {
    if (filters.owner === "mine" && todo.ownerId !== meId) return false;
    if (filters.owner === "unassigned" && todo.ownerId !== null) return false;
    if (
      filters.owner !== "mine" &&
      filters.owner !== "all" &&
      filters.owner !== "unassigned" &&
      String(todo.ownerId) !== filters.owner
    ) {
      return false;
    }
    if (filters.tag !== "all" && !todo.tags.includes(filters.tag)) return false;
    if (filters.status !== "any" && todo.status !== filters.status) return false;
    return true;
  });

export type DueGroupKey = "overdue" | "today" | "upcoming" | "someday";

export interface DueGroup {
  key: DueGroupKey;
  todos: StaffTodo[];
}

const GROUP_ORDER: DueGroupKey[] = ["overdue", "today", "upcoming", "someday"];

/** Which group an open task belongs to, given today's date ("YYYY-MM-DD", the viewer's own). */
export const dueGroupOf = (dueOn: string | null, today: string): DueGroupKey => {
  if (!dueOn) return "someday";
  // ISO dates compare correctly as strings.
  if (dueOn < today) return "overdue";
  if (dueOn === today) return "today";
  return "upcoming";
};

/**
 * Open tasks split into Overdue, Due today, Upcoming and No due date, keeping the order the
 * server gave (soonest first). Empty groups are left out.
 */
export const groupOpenTodos = (todos: StaffTodo[], today: string): DueGroup[] => {
  const buckets = new Map<DueGroupKey, StaffTodo[]>(GROUP_ORDER.map(key => [key, []]));
  for (const todo of todos) buckets.get(dueGroupOf(todo.dueOn, today))!.push(todo);
  return GROUP_ORDER.map(key => ({ key, todos: buckets.get(key)! })).filter(
    group => group.todos.length > 0,
  );
};

/** Every tag in use, A to Z, for the tag filter. */
export const collectTags = (todos: StaffTodo[]): string[] =>
  [...new Set(todos.flatMap(todo => todo.tags))].sort((a, b) => a.localeCompare(b));

/**
 * A tag as the server will store it: no leading #, spaces as hyphens, lowercase. Done here too
 * so the chip shows what will be saved, and a duplicate is caught before it is sent.
 */
export const normalizeTag = (raw: string): string =>
  raw.trim().replace(/^#+/, "").replace(/\s+/g, "-").toLowerCase().slice(0, 40);

/** Adds what was typed (one tag, or several separated by commas) to a tag list, skipping repeats. */
export const addTags = (existing: string[], typed: string): string[] => {
  const next = [...existing];
  for (const part of typed.split(",")) {
    const tag = normalizeTag(part);
    if (tag && !next.includes(tag)) next.push(tag);
  }
  return next.slice(0, 12);
};

/** A task's own address, to share: it opens the list with that task open. */
export const taskAddress = (origin: string, id: string): string =>
  `${origin}${ROUTES.STAFF_TODO_TASK(id)}`;

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a Date, in the viewer's own timezone (never UTC, which can be yesterday). */
export const toIsoDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * "3 Dec" from a calendar date, with the year only when it isn't this year. Built from its parts
 * rather than `new Date(iso)`, which reads a bare date as UTC midnight and shows the previous day
 * to anyone west of Greenwich.
 */
export const formatShortDay = (isoDate: string, now: Date = new Date()): string => {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year === now.getFullYear() ? {} : { year: "numeric" }),
  });
};

/** The done count and total of a task's sub-tasks. */
export const subtaskProgress = (todo: StaffTodo): { done: number; total: number } => ({
  done: todo.subtasks.filter(s => s.done).length,
  total: todo.subtasks.length,
});
