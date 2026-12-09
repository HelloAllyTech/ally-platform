import { useMemo, useSyncExternalStore } from "react";

import { useGetManualTreeQuery } from "@api";
import type { ManualDataValue } from "@pages/Roadmap/manual/hooks/useManualData";

import { hubPath } from "../hubRoutes";

/**
 * What the Hub's left panel and the Manual page share: the panel's search field and "Recent
 * changes" open the palette and the change log the page shows; the filter button shows the tree's
 * Role and Surface chips. One small store, like the Interviews view (chunk 10e), so the desktop
 * panel and the phone drawer agree.
 */
export interface HubManualUi {
  paletteOpen: boolean;
  filtersOpen: boolean;
  changes: { open: boolean; slug: string | null };
}

let ui: HubManualUi = {
  paletteOpen: false,
  filtersOpen: false,
  changes: { open: false, slug: null },
};
const listeners = new Set<() => void>();

export const setHubManualUi = (patch: Partial<HubManualUi>): void => {
  ui = { ...ui, ...patch };
  listeners.forEach(listener => listener());
};

/** For tests: back to closed. */
export const resetHubManualUi = (): void =>
  setHubManualUi({ paletteOpen: false, filtersOpen: false, changes: { open: false, slug: null } });

export const useHubManualUi = (): HubManualUi =>
  useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ui,
    () => ui,
  );

/** The slug of a Hub Manual address, or null on the front page (and anywhere else). */
export const manualSlugFrom = (pathname: string): string | null => {
  const base = `${hubPath.manual()}/`;
  if (!pathname.startsWith(base)) return null;
  const rest = pathname.slice(base.length).split("/")[0];
  return rest ? decodeURIComponent(rest) : null;
};

/**
 * The manual's pages (`GET /v1/product-manual/tree`, cached by RTK, so the panel and the page make
 * one request) and the context value the old Manual's components read, with links that stay in the
 * Hub.
 */
export const useHubManualData = () => {
  const tree = useGetManualTreeQuery();
  const pages = useMemo(() => tree.data ?? [], [tree.data]);
  const data = useMemo<ManualDataValue>(
    () => ({
      pages,
      bySlug: new Map(pages.map(page => [page.slug, page])),
      hrefFor: hubPath.manualPage,
    }),
    [pages],
  );
  return { tree, pages, data };
};
