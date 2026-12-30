import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import {
  type GetProductUpdatesParams,
  type ProductUpdate,
  type ProductUpdateAudience,
  type ProductUpdateKind,
  type ProductUpdateSurface,
  useGetProductUpdatesQuery,
} from "@api";
import { FeatureToggleKey, Permissions } from "@constants";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

/**
 * Product updates in the Hub (chunk 10k) read the old page's API as it is (`/v1/product-updates`,
 * the `productUpdates` slice): no Hub table, no migration.
 */

/** Who may see Updates: whoever could open the old Product updates page (EDIT_BLOG + toggle). */
export const canSeeUpdates = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.EDIT_BLOG]) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_UPDATES);

export const useCanSeeUpdates = (): { allowed: boolean; accessKnown: boolean } => {
  const { permissions, features } = useRoadmapAccess();
  return {
    allowed: canSeeUpdates(permissions, features),
    /** False until the signed-in person's permissions have loaded (a cold load of a Hub page). */
    accessKnown: permissions.length > 0,
  };
};

export type UpdatesView = "all" | "live" | "waiting";
export const UPDATES_VIEWS: UpdatesView[] = ["all", "live", "waiting"];
const VIEW_STATUS: Record<UpdatesView, GetProductUpdatesParams["status"]> = {
  all: undefined,
  live: "live",
  waiting: "merged",
};

export interface UpdatesFilters {
  audience: ProductUpdateAudience | "";
  surface: ProductUpdateSurface | "";
  /** The API has no kind filter: Kind narrows the rows already loaded. */
  kinds: ProductUpdateKind[];
  showHidden: boolean;
}

export const NO_UPDATE_FILTERS: UpdatesFilters = {
  audience: "",
  surface: "",
  kinds: [],
  showHidden: false,
};

export const updateFilterCount = (f: UpdatesFilters): number =>
  (f.audience ? 1 : 0) + (f.surface ? 1 : 0) + f.kinds.length + (f.showHidden ? 1 : 0);

/** The API's ceiling per request (ally-be GetProductUpdatesDto `@Max(100)`). */
export const UPDATES_PAGE_SIZE = 100;
/** "Load more" stops after this many pages (500 updates); today there are about 200. */
export const UPDATES_MAX_PAGES = 5;
const SEARCH_DEBOUNCE_MS = 400;

interface ListState {
  view: UpdatesView;
  filters: UpdatesFilters;
  /** What is typed in the picker: a search within the view. */
  query: string;
  pages: number;
}

// One choice for every copy of the list (the desktop panel, the phone drawer, the phone page).
let state: ListState = { view: "all", filters: NO_UPDATE_FILTERS, query: "", pages: 1 };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const setState = (patch: Partial<ListState>) => {
  // Anything but "Load more" starts again from the first page.
  state = { ...state, pages: 1, ...patch };
  listeners.forEach(l => l());
};

/** For tests: back to All updates, no filters, no search. */
export const resetUpdatesList = () =>
  setState({ view: "all", filters: NO_UPDATE_FILTERS, query: "" });

const useDebounced = (value: string): string => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [value]);
  return debounced;
};

const paramsFor = (
  view: UpdatesView,
  f: UpdatesFilters,
  search: string,
  limit: number,
  offset: number,
): GetProductUpdatesParams => {
  const p: GetProductUpdatesParams = { limit, offset };
  const status = VIEW_STATUS[view];
  if (status) p.status = status;
  if (f.audience) p.audience = f.audience;
  if (f.surface) p.surface = f.surface;
  // Hidden updates stay off the list until asked for, as on the old page.
  if (!f.showHidden) p.hidden = false;
  if (search) p.search = search;
  return p;
};

/**
 * The list on the left: the view (All updates, Live, Waiting on release), the filters, the search
 * typed in the picker, and up to five pages of 100 behind "Load more". Each view's count is the
 * server's, from a one-row request, so it covers updates not loaded yet.
 */
export const useHubUpdatesList = () => {
  const { allowed } = useCanSeeUpdates();
  const s = useSyncExternalStore(subscribe, () => state);
  const search = useDebounced(s.query.trim());
  const skip = !allowed;

  // One request per page, always five hook calls (those past "Load more" are skipped). RTK Query
  // keys its cache on the arguments' values, so new objects each render are fine.
  const pageArgs = (i: number) =>
    paramsFor(s.view, s.filters, search, UPDATES_PAGE_SIZE, i * UPDATES_PAGE_SIZE);
  const pageOpts = (i: number) => ({ skip: skip || i >= s.pages });
  const pages = [
    useGetProductUpdatesQuery(pageArgs(0), pageOpts(0)),
    useGetProductUpdatesQuery(pageArgs(1), pageOpts(1)),
    useGetProductUpdatesQuery(pageArgs(2), pageOpts(2)),
    useGetProductUpdatesQuery(pageArgs(3), pageOpts(3)),
    useGetProductUpdatesQuery(pageArgs(4), pageOpts(4)),
  ];

  const countArgs = (v: UpdatesView) => paramsFor(v, s.filters, search, 1, 0);
  const counts = {
    all: useGetProductUpdatesQuery(countArgs("all"), { skip }).data?.count,
    live: useGetProductUpdatesQuery(countArgs("live"), { skip }).data?.count,
    waiting: useGetProductUpdatesQuery(countArgs("waiting"), { skip }).data?.count,
  } as Record<UpdatesView, number | undefined>;

  const first = pages[0];
  const loadedRows = pages.slice(0, s.pages).flatMap(p => p.data?.updates ?? []) as ProductUpdate[];
  const total = first.data?.count ?? 0;
  const { kinds } = s.filters;
  const rows = kinds.length ? loadedRows.filter(u => kinds.includes(u.kind)) : loadedRows;
  const canLoadMore = loadedRows.length < total && s.pages < UPDATES_MAX_PAGES;
  const loadMore = useCallback(() => {
    state = { ...state, pages: Math.min(state.pages + 1, UPDATES_MAX_PAGES) };
    listeners.forEach(l => l());
  }, []);

  return {
    allowed,
    view: s.view,
    filters: s.filters,
    query: s.query,
    setView: (view: UpdatesView) => setState({ view }),
    setFilters: (filters: UpdatesFilters) => setState({ filters }),
    setQuery: (query: string) => setState({ query }),
    rows,
    /** The view's count: the server's, or, with Kind on, the rows loaded that match. */
    count: kinds.length ? rows.length : first.data ? total : undefined,
    /** With Kind on, more pages may hold more matches. */
    countIsPartial: kinds.length > 0 && canLoadMore,
    counts: kinds.length ? ({} as Record<UpdatesView, number | undefined>) : counts,
    loaded: !!first.data,
    isError: first.isError,
    isFetchingMore: pages.slice(1, s.pages).some(p => p.isFetching),
    refetch: first.refetch,
    canLoadMore,
    loadMore,
  };
};
