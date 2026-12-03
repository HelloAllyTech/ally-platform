import type { RoadmapItemsQuery, RoadmapQueueSort, RoadmapQueueView } from "@types";

import { displayCode, storedCode } from "./ideaCode";

/**
 * The Queue's state, and its one URL-safe encoding (§4.11 "Everything has a link").
 *
 * The filter params are EXACTLY the query params of `GET /v1/roadmap/items` (P2 contract), so the
 * URL, the request and a saved view's `state.queue` are one encoding: lists comma-joined, flags
 * `1`. Page-only state (the open idea, the saved view) uses keys the API never reads.
 */

/**
 * The Queue is one list. What used to be separate views are filters: five default views (they can't
 * be removed) and the saved views a person makes. Every idea on the board is in All, and in exactly
 * one of the other four, read from its one stage (US-01):
 *
 * - To build (id `todo`, kept for saved links): Drafted, Planning and Planned. The seven
 *   stages fold into three tabs on purpose (2026-11-28 redesign): the three steps before any work
 *   starts are one queue the Owner works from the top, and the stepper and tag on each row say
 *   which of the three it is.
 * - Building, Released, and Not pursuing (id `declined`).
 *
 * Rough idea never reaches the board: drafts live in the Drafts tab, shared with everyone; one
 * person (the author, by claim) works on each until it is submitted.
 *
 * The Roadmap opens on All. There is no Needs you tab (removed 2026-12-02): what waits on you is
 * the Needs you filter, and an old `view=needs-you` link opens All with that filter on.
 *
 * My To Do (id `my-todo`, added 2026-12-03) is the one view that cuts across the stages: the ideas
 * you lead that are still in play (Drafted, Planning, Planned and Building). An idea in it is also
 * in its own stage tab; Released, Not pursuing and Archived ideas are never in it.
 */
export type DefaultViewId =
  | "all"
  | "my-todo"
  | "todo"
  | "building"
  | "released"
  | "declined"
  | "archived";
// The stage tabs in stage order, Archived, then All and My To Do at the end.
export const DEFAULT_VIEW_IDS: DefaultViewId[] = [
  "todo",
  "building",
  "released",
  "declined",
  "archived",
  "all",
  "my-todo",
];
/** The tabs that always close the row, in this order, wherever a saved order put them. */
const CLOSING_VIEWS: string[] = ["all", "my-todo"];

/** Every stage on the board except Archived: what All shows (archived cards have their own tab). */
export const LIVE_STAGES = [
  "drafted",
  "planning",
  "planned",
  "building",
  "released",
  "not_pursuing",
] as const;

export const QUEUE_VIEWS: RoadmapQueueView[] = ["for-you", "leading", "to-triage", "all"];

export const QUEUE_SORTS: RoadmapQueueSort[] = [
  "rank",
  "waiting",
  "newest",
  "votes",
  "activity",
  "stageAge",
  "stageNewest",
];

/** Multi-value filters (comma-joined on the wire). */
export const LIST_FILTER_KEYS = [
  "stage",
  "review",
  "goal",
  "author",
  "lead",
  "service",
  "source",
] as const;
export type ListFilterKey = (typeof LIST_FILTER_KEYS)[number];

/** On/off filters (`1` on the wire, absent when off). */
export const FLAG_FILTER_KEYS = [
  "openQuestion",
  "votedByMe",
  "ledByMe",
  "wroteByMe",
  "needsYou",
] as const;
export type FlagFilterKey = (typeof FLAG_FILTER_KEYS)[number];

export interface QueueFilters {
  q?: string;
  stage?: string[];
  review?: string[];
  goal?: string[];
  author?: string[];
  lead?: string[];
  service?: string[];
  /** Where the idea came from: staff, pm_agent, debrief… */
  source?: string[];
  openQuestion?: boolean;
  votedByMe?: boolean;
  /** Ideas I build. */
  ledByMe?: boolean;
  /** Ideas I wrote. */
  wroteByMe?: boolean;
  /** Something is waiting on me: an agent question, a decision, an @mention. */
  needsYou?: boolean;
  /** YYYY-MM. */
  month?: string;
}

export interface QueueState {
  /** The default view you are on. A saved view reads as All with its own filters (`savedViewId`). */
  view: DefaultViewId;
  filters: QueueFilters;
  /** Absent = the view's own default sort. */
  sort?: RoadmapQueueSort;
  /** The saved view this state started from, if any. */
  savedViewId?: string;
  /** The idea open in the reading pane. */
  open?: string;
}

/** URL keys the page owns; the API never sees these. */
export const PAGE_KEYS = { open: "open", savedView: "sv" } as const;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The stages the To build tab holds (US-01). */
export const BEFORE_BUILDING = ["drafted", "planning", "planned"] as const;

/** What each default view is: the filters it implies, and the sort it opens on. */
export const DEFAULT_VIEWS: Record<
  DefaultViewId,
  { filters: QueueFilters; sort: RoadmapQueueSort }
> = {
  // All has no filter of its own; effectiveFilters leaves archived cards out of it.
  all: { filters: {}, sort: "rank" },
  // To build: ranked, so the Owner picks from the top.
  todo: { filters: { stage: [...BEFORE_BUILDING] }, sort: "rank" },
  building: { filters: { stage: ["building"] }, sort: "activity" },
  released: { filters: { stage: ["released"] }, sort: "stageNewest" },
  declined: { filters: { stage: ["not_pursuing"] }, sort: "stageNewest" },
  archived: { filters: { stage: ["archived"] }, sort: "stageNewest" },
  // My To Do: ideas I lead that are still in play. Ranked, like To build, so the top is next.
  "my-todo": { filters: { ledByMe: true, stage: [...BEFORE_BUILDING, "building"] }, sort: "rank" },
};

/** A saved view that names no sort opens on Rank. */
export const SAVED_VIEW_DEFAULT_SORT: RoadmapQueueSort = "rank";

/**
 * Apply a person's saved tab order to the tabs there are (the default views and their saved views).
 * Ids that no longer exist are dropped; tabs the saved list doesn't mention follow, in order. All
 * and then My To Do always close the row (2026-12-02, 2026-12-03), wherever a saved order put them.
 */
export const orderViews = <T extends string>(
  allowed: T[],
  saved: readonly string[] | undefined,
): T[] => {
  const picked = (saved ?? []).filter(
    (id, i, all): id is T => allowed.includes(id as T) && all.indexOf(id) === i,
  );
  const rest = allowed.filter(view => !picked.includes(view));
  const ordered = [...picked, ...rest];
  return [
    ...ordered.filter(view => !CLOSING_VIEWS.includes(view)),
    ...CLOSING_VIEWS.flatMap(closing => ordered.filter(view => view === closing)),
  ];
};

/** The sort a default view opens on. Legacy view ids fall back to Rank. */
export const defaultSortFor = (view: string): RoadmapQueueSort =>
  DEFAULT_VIEWS[view as DefaultViewId]?.sort ?? SAVED_VIEW_DEFAULT_SORT;

/** Legacy: the old For you view came back in sections. Nothing is sectioned any more. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const isSectionedView = (_view: string): boolean => false;

/**
 * A view name from an old link, a remembered view or a saved view, read as the default view and
 * extra filters it falls under now: For you was ideas waiting on you, Leading ideas you lead, and
 * To triage is To do.
 */
export const readView = (
  raw: string | null | undefined,
): { view: DefaultViewId; filters: QueueFilters } | null => {
  if (!raw) return null;
  if ((DEFAULT_VIEW_IDS as string[]).includes(raw))
    return { view: raw as DefaultViewId, filters: {} };
  if (raw === "to-triage") return { view: "todo", filters: {} };
  if (raw === "leading") return { view: "all", filters: { ledByMe: true } };
  // The retired Needs you tab (and For you before it): an old link or saved view keeps meaning
  // "waits on me", as the Needs you filter on All.
  if (raw === "needs-you" || raw === "for-you") return { view: "all", filters: { needsYou: true } };
  return null;
};

/** The filters a request or a count carries: the default view's own, then the person's on top. */
export const effectiveFilters = (state: Pick<QueueState, "view" | "filters">): QueueFilters => {
  const filters = { ...state.filters, ...DEFAULT_VIEWS[state.view].filters };
  // All is every live card: archived ones show only under Archived, unless the person filters by
  // stage themselves (then their stages are what they asked for).
  if (state.view === "all" && !filters.stage?.length) {
    return { ...filters, stage: [...LIVE_STAGES] };
  }
  return filters;
};

const splitList = (raw: string | null): string[] | undefined => {
  if (!raw) return undefined;
  const values = raw
    .split(",")
    .map(v => v.trim())
    .filter(Boolean);
  return values.length ? Array.from(new Set(values)) : undefined;
};

/** Normalise filters: drop empties, dedupe and sort lists so equal filters compare equal. */
export const normaliseFilters = (filters: QueueFilters): QueueFilters => {
  const out: QueueFilters = {};
  const q = filters.q?.trim();
  if (q) out.q = q;
  for (const key of LIST_FILTER_KEYS) {
    const values = filters[key];
    if (Array.isArray(values)) {
      const clean = Array.from(new Set(values.map(v => String(v).trim()).filter(Boolean))).sort();
      if (clean.length) out[key] = clean;
    }
  }
  for (const key of FLAG_FILTER_KEYS) {
    if (filters[key]) out[key] = true;
  }
  if (filters.month && MONTH_RE.test(filters.month)) out.month = filters.month;
  return out;
};

/** Filters → the contract's string params (also a saved view's `state.queue`). */
export const filtersToParams = (filters: QueueFilters): Record<string, string> => {
  const clean = normaliseFilters(filters);
  const params: Record<string, string> = {};
  if (clean.q) params.q = clean.q;
  for (const key of LIST_FILTER_KEYS) {
    const values = clean[key];
    if (values?.length) params[key] = values.join(",");
  }
  for (const key of FLAG_FILTER_KEYS) {
    if (clean[key]) params[key] = "1";
  }
  if (clean.month) params.month = clean.month;
  return params;
};

/** The contract's string params → filters. Unknown keys are ignored. */
export const paramsToFilters = (
  params: URLSearchParams | Record<string, string | undefined>,
): QueueFilters => {
  const get = (key: string): string | null =>
    params instanceof URLSearchParams ? params.get(key) : (params[key] ?? null);
  const filters: QueueFilters = {};
  const q = get("q");
  if (q) filters.q = q;
  for (const key of LIST_FILTER_KEYS) {
    const values = splitList(get(key));
    if (values) filters[key] = values;
  }
  for (const key of FLAG_FILTER_KEYS) {
    if (get(key) === "1") filters[key] = true;
  }
  const month = get("month");
  if (month) filters.month = month;
  return normaliseFilters(filters);
};

/**
 * Read the Queue's state from the URL. A view name from before the default views reads as the
 * view and filters it falls under now, so an old link or saved view still opens on the same ideas.
 * With no view in the URL the Roadmap opens on All, whatever view was last open.
 */
export const decodeQueueState = (search: URLSearchParams): QueueState => {
  const fromUrl = readView(search.get("view"));
  const chosen = fromUrl ?? { view: "all" as DefaultViewId, filters: {} };
  const view = chosen.view;

  const rawSort = search.get("sort") as RoadmapQueueSort | null;
  const sort = rawSort && QUEUE_SORTS.includes(rawSort) ? rawSort : undefined;

  // Filters a legacy view name implies (For you, Leading) ride along; the URL's own come after.
  const state: QueueState = {
    view,
    filters: normaliseFilters({ ...chosen.filters, ...paramsToFilters(search) }),
  };
  if (sort) state.sort = sort;
  const savedViewId = search.get(PAGE_KEYS.savedView);
  if (savedViewId) state.savedViewId = savedViewId;
  const open = search.get(PAGE_KEYS.open);
  // An IDEA-nnnn link and an OPP-nnnn link open the same idea (US-04); state holds the stored form.
  if (open) state.open = storedCode(open) ?? open;
  return state;
};

/** Write the Queue's state as URL params, defaults omitted so links stay short. */
export const encodeQueueState = (state: QueueState): URLSearchParams => {
  const params = new URLSearchParams();
  params.set("view", state.view);
  for (const [key, value] of Object.entries(filtersToParams(state.filters))) params.set(key, value);
  if (state.sort && state.sort !== defaultSortFor(state.savedViewId ? "saved" : state.view)) {
    params.set("sort", state.sort);
  }
  if (state.savedViewId) params.set(PAGE_KEYS.savedView, state.savedViewId);
  if (state.open) params.set(PAGE_KEYS.open, displayCode(state.open));
  return params;
};

/**
 * The request for `GET /v1/roadmap/items`. It is always the one list (`all`): the default view's
 * own filters and the person's go in as filters, and `sort` is the one in force. The cursor is the
 * page's.
 */
export const toItemsQuery = (state: QueueState, cursor?: string): RoadmapItemsQuery => {
  const query: RoadmapItemsQuery = {
    view: "all",
    ...(filtersToParams(effectiveFilters(state)) as Omit<RoadmapItemsQuery, "view">),
  };
  query.sort = state.sort ?? defaultSortFor(state.savedViewId ? "saved" : state.view);
  if (cursor) query.cursor = cursor;
  return query;
};

export const activeFilterCount = (filters: QueueFilters): number => {
  const clean = normaliseFilters(filters);
  let count = 0;
  for (const key of LIST_FILTER_KEYS) count += clean[key]?.length ?? 0;
  for (const key of FLAG_FILTER_KEYS) if (clean[key]) count += 1;
  if (clean.month) count += 1;
  return count;
};

export const hasActiveFilters = (filters: QueueFilters): boolean =>
  activeFilterCount(filters) > 0 || !!normaliseFilters(filters).q;

/** One removable chip under the view bar. */
export interface FilterChip {
  key: ListFilterKey | FlagFilterKey | "month" | "q";
  value?: string;
}

export const filterChips = (filters: QueueFilters): FilterChip[] => {
  const clean = normaliseFilters(filters);
  const chips: FilterChip[] = [];
  if (clean.q) chips.push({ key: "q", value: clean.q });
  for (const key of LIST_FILTER_KEYS) {
    for (const value of clean[key] ?? []) chips.push({ key, value });
  }
  for (const key of FLAG_FILTER_KEYS) if (clean[key]) chips.push({ key });
  if (clean.month) chips.push({ key: "month", value: clean.month });
  return chips;
};

export const removeChip = (filters: QueueFilters, chip: FilterChip): QueueFilters => {
  const next: QueueFilters = { ...normaliseFilters(filters) };
  if (chip.key === "q" || chip.key === "month") {
    delete next[chip.key];
  } else if ((FLAG_FILTER_KEYS as readonly string[]).includes(chip.key)) {
    delete next[chip.key as FlagFilterKey];
  } else {
    const key = chip.key as ListFilterKey;
    next[key] = (next[key] ?? []).filter(v => v !== chip.value);
  }
  return normaliseFilters(next);
};

/** Filters and sort as one comparable string (for "is this saved view changed?"). */
export const queueSignature = (filters: QueueFilters, sort: RoadmapQueueSort | undefined) =>
  JSON.stringify({ f: filtersToParams(filters), s: sort ?? null });

/** A saved view's payload: the contract's params plus view and sort, all strings. */
export const savedViewPayload = (state: QueueState): Record<string, string> => {
  const payload: Record<string, string> = {
    view: "all",
    ...filtersToParams(effectiveFilters(state)),
  };
  if (state.sort) payload.sort = state.sort;
  return payload;
};

/** Read a saved view's payload back. Unknown or disallowed views fall back like a URL does. */
export const stateFromSavedView = (
  payload: Record<string, string>,
  savedViewId: string,
): QueueState => {
  // A payload that names no view is an All view.
  const decoded = decodeQueueState(new URLSearchParams({ view: "all", ...payload }));
  // A saved view is its own list: it starts from All, whatever view it was saved from. The
  // default view it was saved on (To do, say) is part of its filters, so nothing is lost.
  const filters = normaliseFilters({ ...DEFAULT_VIEWS[decoded.view].filters, ...decoded.filters });
  return { ...decoded, view: "all", filters, savedViewId, open: undefined };
};
