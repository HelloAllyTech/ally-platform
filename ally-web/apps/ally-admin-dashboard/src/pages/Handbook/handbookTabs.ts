import type React from "react";

import type { HandbookOverview, HandbookSource } from "@api";
import { en } from "@constants";

import { DocumentsTab } from "./DocumentsTab";
import { OverviewTab } from "./OverviewTab";

import type { HandbookUploads } from "./upload/useHandbookUploads";

/** A query's state as a tab needs it: the data, whether it is first loading, and how to retry. */
export interface HandbookQueryState<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/** Everything the page hands each tab. Tabs read it; the page owns the queries and the uploads. */
export interface HandbookTabContext {
  slug: string;
  overview: HandbookQueryState<HandbookOverview>;
  sources: HandbookQueryState<HandbookSource[]>;
  /** The uploads in progress this session, with their SESSION-ONLY display names. */
  uploads: HandbookUploads;
  /** Opens the system file dialog. */
  onChooseFiles: () => void;
  goToTab: (id: string) => void;
}

export interface HandbookTabDef {
  /** The `?tab=` value. */
  id: string;
  label: string;
  Component: React.FC<HandbookTabContext>;
}

/**
 * The tabs, in order. THE SEAM FOR PART 2: Handbook, Versions and Settings are added here and
 * nowhere else; the page, the URL and the tab strip all read this list. Don't list a tab until it
 * exists: a tab that opens nothing is worse than no tab.
 */
export const getHandbookTabs = (): HandbookTabDef[] => [
  { id: "overview", label: en.handbook.tabs.overview, Component: OverviewTab },
  { id: "documents", label: en.handbook.tabs.documents, Component: DocumentsTab },
];

export const DEFAULT_HANDBOOK_TAB = "overview";
