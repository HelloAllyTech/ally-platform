import React from "react";

import { useNavigate } from "react-router-dom";

import { ROUTES, en } from "@constants";

import { QueueTab, QueueTabs } from "./QueueTabs";
import { useQueueTabOrder } from "../hooks/useQueueTabOrder";
import { DEFAULT_VIEW_IDS } from "../utils/queueState";

/**
 * The Queue's fixed first tab: My drafts. It is a page of its own, so it never drags, and the Queue
 * and My drafts both draw the same row. (The PM Agent's suggestions are not a tab: they land in To
 * build as Drafted ideas marked "PM Agent".)
 */
export const DRAFTS_TAB_ID = "drafts";

/** Where a fixed tab goes, or null for a Queue view. */
export const leadTabRoute = (id: string): string | null =>
  id === DRAFTS_TAB_ID ? ROUTES.ROADMAP_DRAFTS : null;

/** Read when drawn, never at module load (tests mock `@constants`). */
export const useQueueLeadTabs = (): QueueTab[] => [
  { id: DRAFTS_TAB_ID, label: en.roadmapV2.drafts.tab, help: en.roadmapV2.drafts.tabHelp },
];

/**
 * The Queue's tab row on My drafts, which is not the Queue itself: the fixed tab, then the Queue's
 * views in this person's order. A view tab goes back to the Queue on it.
 */
export const QueueTabRow: React.FC<{ active: string; scroll: boolean }> = ({ active, scroll }) => {
  const navigate = useNavigate();
  const leads = useQueueLeadTabs();
  const { views } = useQueueTabOrder(DEFAULT_VIEW_IDS);
  const copy = en.roadmapV2;
  return (
    <div className="border-b border-border-light px-4 py-2">
      <QueueTabs
        leads={leads}
        tabs={views.map(id => ({ id, label: copy.views[id] ?? id, help: copy.viewsHelp[id] }))}
        active={active}
        onSelect={id => {
          if (id === active) return;
          navigate(leadTabRoute(id) ?? `${ROUTES.ROADMAP}?view=${encodeURIComponent(id)}`);
        }}
        scroll={scroll}
      />
    </div>
  );
};
