import { createContext, useContext, useEffect, useState } from "react";

import type { ManualPageRow } from "@types";

import { manualHref } from "../utils/wikilinks";

/**
 * What every manual component needs from the tree without asking for it again: the rows by slug
 * (wikilink checks and hover previews use these, so a preview never makes a request).
 */
export interface ManualDataValue {
  pages: ManualPageRow[];
  bySlug: Map<string, ManualPageRow>;
  /**
   * Where a link to a manual page goes. Unset: the old Roadmap's `/roadmap/manual/:slug`. The
   * Product Hub's Manual (chunk 10j) sets it, so its links stay inside the Hub.
   */
  hrefFor?: (slug: string) => string;
}

export const ManualDataContext = createContext<ManualDataValue>({
  pages: [],
  bySlug: new Map(),
});

export const useManualData = (): ManualDataValue => useContext(ManualDataContext);

/** Where a manual page's link goes on the surface showing it (the old Roadmap or the Hub). */
export const useManualHref = (): ((slug: string) => string) =>
  useContext(ManualDataContext).hrefFor ?? manualHref;

/** True while the tab is visible: the state banner polls only then. */
export const usePageVisible = (): boolean => {
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
};
