import type React from "react";

import type { HandbookOverview, HandbookRun, HandbookSource } from "@api";
import { en } from "@constants";

import { HandbookTab } from "./book/HandbookTab";
import { DocumentsTab } from "./DocumentsTab";
import { OverviewTab } from "./OverviewTab";
import { SettingsTab } from "./SettingsTab";
import { VersionsTab } from "./VersionsTab";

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
  /**
   * The update the Overview names, at its freshest: polled every 2 s while it runs. Null when there
   * is none (or none in the last 24 hours).
   */
  run: HandbookRun | null;
  /** The uploads in progress this session, with their SESSION-ONLY display names. */
  uploads: HandbookUploads;
  /** Opens the system file dialog. */
  onChooseFiles: () => void;
  /** Switches tab. `extra` sets that tab's own `?…` values (`chapter`, `version`, `view`). */
  goToTab: (id: string, extra?: Record<string, string>) => void;
}

export interface HandbookTabDef {
  /** The `?tab=` value. */
  id: string;
  label: string;
  Component: React.FC<HandbookTabContext>;
}

/**
 * The tabs, in order (PLAN §11: Overview · Documents · Handbook · Versions · Settings). Tabs are
 * added here and nowhere else; the page, the URL and the tab strip all read this list.
 */
export const getHandbookTabs = (): HandbookTabDef[] => [
  { id: "overview", label: en.handbook.tabs.overview, Component: OverviewTab },
  { id: "documents", label: en.handbook.tabs.documents, Component: DocumentsTab },
  { id: "handbook", label: en.handbook.tabs.handbook, Component: HandbookTab },
  { id: "versions", label: en.handbook.tabs.versions, Component: VersionsTab },
  { id: "settings", label: en.handbook.tabs.settings, Component: SettingsTab },
];

export const DEFAULT_HANDBOOK_TAB = "overview";
