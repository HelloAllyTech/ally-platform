import { displayCode } from "../../Opportunity/access/ideaCode";

import type { RoadmapDraftRow } from "../../../types/roadmapV2Flow";

/**
 * The Filter, Sort and Search the Drafts tab keeps under its tabs. Drafts come back from the server
 * in one small list, so all three work on that list in the browser.
 */
export type DraftSort = "edited" | "editedOldest" | "checks" | "title";

export const DRAFT_SORTS: DraftSort[] = ["edited", "editedOldest", "checks", "title"];

/** Chosen values per filter section: `author` holds author ids, `flags` holds the flag names. */
export type DraftFilter = Record<string, string[]>;

export interface DraftListState {
  search: string;
  filter: DraftFilter;
  sort: DraftSort;
}

export const DEFAULT_DRAFT_LIST: DraftListState = { search: "", filter: {}, sort: "edited" };

/** Every check met: the draft can be submitted. */
export const isDraftReady = (row: RoadmapDraftRow): boolean =>
  row.readiness ? row.readiness.ready : row.checksTotal > 0 && row.checksMet >= row.checksTotal;

/** Drafts are shared: an older server sends no `mine`, and then every row is yours. */
export const isMine = (row: RoadmapDraftRow): boolean => row.mine !== false;

const FLAGS: Record<string, (row: RoadmapDraftRow) => boolean> = {
  mine: isMine,
  ready: isDraftReady,
  handover: row => !!row.pendingTransfer,
};

const matchesSearch = (row: RoadmapDraftRow, needle: string): boolean => {
  const haystack = [row.title, row.code, displayCode(row.code), row.author?.name]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return needle.split(/\s+/).every(word => haystack.includes(word));
};

const matchesFilter = (row: RoadmapDraftRow, filter: DraftFilter): boolean => {
  const authors = filter.author ?? [];
  if (authors.length && !authors.includes(String(row.author?.id ?? ""))) return false;
  // Every chosen flag has to hold.
  return (filter.flags ?? []).every(flag => FLAGS[flag]?.(row) ?? true);
};

const time = (iso: string): number => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};

const COMPARE: Record<DraftSort, (a: RoadmapDraftRow, b: RoadmapDraftRow) => number> = {
  edited: (a, b) => time(b.updatedAt) - time(a.updatedAt),
  editedOldest: (a, b) => time(a.updatedAt) - time(b.updatedAt),
  checks: (a, b) => b.checksMet - a.checksMet || time(b.updatedAt) - time(a.updatedAt),
  title: (a, b) =>
    (a.title ?? "").localeCompare(b.title ?? "", undefined, { sensitivity: "base" }) ||
    time(b.updatedAt) - time(a.updatedAt),
};

/** The rows the tab shows: searched, filtered, then sorted. The server's list is left alone. */
export const applyDraftList = (
  rows: RoadmapDraftRow[],
  state: DraftListState,
): RoadmapDraftRow[] => {
  const needle = state.search.trim().toLowerCase();
  return rows
    .filter(row => (needle ? matchesSearch(row, needle) : true) && matchesFilter(row, state.filter))
    .sort(COMPARE[state.sort]);
};

/** Whether the person has narrowed the list, so an empty result can say "nothing matches". */
export const isDraftListNarrowed = (state: DraftListState): boolean =>
  !!state.search.trim() || Object.values(state.filter).some(list => list.length > 0);

/** The people who wrote the drafts on the list, for the Author section, by name. */
export const draftAuthors = (rows: RoadmapDraftRow[]): { value: string; label: string }[] => {
  const map = new Map<string, string>();
  rows.forEach(row => row.author && map.set(String(row.author.id), row.author.name));
  return [...map.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
};
