import { useCallback, useMemo, useSyncExternalStore } from "react";

import { useGetBugFindingsQuery } from "@api/bugHunter";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";

import { canDecideBugs, canSeeHubBugs } from "./bugModel";
import {
  type FindingsFilters,
  EMPTY_FILTERS,
  buildFacetCounts,
  buildFindingsView,
  countTabs,
} from "../../BugHunter/findingsView";
import { type LifecycleBucket, defaultBucket } from "../../BugHunter/lifecycleBucket";

/**
 * The same request Bug Hunter's own table and the old Roadmap's Bugs tab make, so the three share
 * one RTK Query cache entry (`BugFindingsTable`'s `{status: "all", limit: 100}`). The compat API
 * returns v2's bugs first, then the old Bug Hunter's history.
 */
export const BUGS_ARGS = { status: "all" as const, limit: 100 };

/** The pane's picker, search and filters: shared by the desktop panel, the phone drawer and list. */
export interface BugsPaneState {
  /** Null until the person picks one: then Needs you when it has anything, else In progress. */
  bucket: LifecycleBucket | null;
  search: string;
  filters: Omit<FindingsFilters, "bucket" | "search">;
}

const START: BugsPaneState = {
  bucket: null,
  search: "",
  filters: {
    repos: [],
    severities: [],
    sources: [],
    age: "all",
    duplicatesOnly: false,
  },
};

let current: BugsPaneState = START;
const listeners = new Set<() => void>();

/** For tests: back to a fresh pane. */
export const resetBugsPane = () => {
  current = START;
  listeners.forEach(l => l());
};

export const useBugsPane = (): [BugsPaneState, (patch: Partial<BugsPaneState>) => void] => {
  const state = useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
  const set = useCallback((patch: Partial<BugsPaneState>) => {
    current = { ...current, ...patch };
    listeners.forEach(l => l());
  }, []);
  return [state, set];
};

/** Who sees Bugs, who may decide, and the list. Skipped (no request) for anyone who can't see it. */
export const useHubBugs = (opts: { pollingInterval?: number } = {}) => {
  const { permissions, features } = useRoadmapAccess();
  const allowed = canSeeHubBugs(permissions, features);
  const list = useGetBugFindingsQuery(BUGS_ARGS, {
    skip: !allowed,
    pollingInterval: opts.pollingInterval ?? 0,
    skipPollingIfUnfocused: true,
  });
  const findings = useMemo(() => list.data?.items ?? [], [list.data]);
  return {
    allowed,
    /** False until the signed-in person's permissions have loaded (a cold load of a Hub page). */
    accessKnown: permissions.length > 0,
    canDecide: canDecideBugs(features),
    findings,
    total: list.data?.count ?? 0,
    loaded: !!list.data,
    isError: list.isError,
    refetch: list.refetch,
  };
};

/** The pane's rows, its bucket counts and facet counts, from the list and the pane's state. */
export const useBugsView = () => {
  const data = useHubBugs();
  const [pane, setPane] = useBugsPane();
  const base: FindingsFilters = {
    ...EMPTY_FILTERS,
    ...pane.filters,
    search: pane.search,
    bucket: "all",
  };
  const counts = countTabs(data.findings, base);
  // Open on the first section with something in it: on prod (11 Dec) nothing needed anyone and
  // nothing was in progress, so the unscoped default opened an empty tab over 83 finished bugs.
  const bucket = pane.bucket ?? defaultBucket(counts, { scoped: true });
  const view = buildFindingsView({
    findings: data.findings,
    total: data.total,
    filters: { ...base, bucket },
    sortKey: "discovered",
    sortDirection: "desc",
    page: 0,
    pageSize: Math.max(1, data.findings.length),
  });
  return {
    ...data,
    pane,
    setPane,
    bucket,
    counts,
    facets: buildFacetCounts(data.findings),
    rows: view.rows,
    windowed: view.windowed,
  };
};

/** Bugs waiting on the viewer, for the panel's count: only people who can decide are waited on. */
export const useBugsWaitingCount = (): number => {
  const { permissions, features } = useRoadmapAccess();
  const asked = canSeeHubBugs(permissions, features) && canDecideBugs(features);
  // The same request as the list: one cache entry, and none at all for people never waited on.
  const { data } = useGetBugFindingsQuery(BUGS_ARGS, { skip: !asked });
  if (!asked || !data) return 0;
  return countTabs(data.items, EMPTY_FILTERS).needs_you;
};
