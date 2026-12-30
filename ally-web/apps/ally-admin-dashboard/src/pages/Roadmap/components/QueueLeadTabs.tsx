import React from "react";

import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import { Permissions, ROUTES, en } from "@constants";
import type { RootState } from "@store";

import { QueueTab, QueueTabs } from "./QueueTabs";
import { DEFAULT_VIEW_IDS } from "../../Opportunity/utils/queueState";
import { useQueueTabOrder } from "../hooks/useQueueTabOrder";

/**
 * The Queue's fixed first tab: My drafts. It is a page of its own, so it never drags, and the Queue
 * and My drafts both draw the same row. (The PM Agent's suggestions are not a tab: they land in To
 * build as Drafted ideas marked "PM Agent".)
 */
export const DRAFTS_TAB_ID = "drafts";

/**
 * The Queue's fixed second tab, right after Drafts: Prioritize, one pair of ideas at a time (the
 * daily email's pairs). Also a page of its own, and only for people who can vote on the Roadmap.
 * Its id and route (`/roadmap/voting`) kept the name it had before it was called Prioritize.
 */
export const VOTING_TAB_ID = "voting";

/** Where a fixed tab goes, or null for a Queue view. */
export const fixedTabRoute = (id: string): string | null =>
  id === DRAFTS_TAB_ID
    ? ROUTES.ROADMAP_DRAFTS
    : id === VOTING_TAB_ID
      ? ROUTES.ROADMAP_VOTING
      : null;

/**
 * The fixed first tabs, in order: Drafts, then Prioritize for whoever holds the Roadmap vote
 * permission (the pick and skip calls need it). Permissions are read from the store, as the tab
 * order is, so the tab row stays light. Read when drawn, never at module load (tests mock
 * `@constants`).
 */
export const useQueueLeadTabs = (): QueueTab[] => {
  const permissions = useSelector((state: RootState) => state.user.permissions);
  const canVote = !!permissions?.includes(Permissions.VOTE_PRODUCT_ROADMAP);
  return [
    { id: DRAFTS_TAB_ID, label: en.roadmapV2.drafts.tab, help: en.roadmapV2.drafts.tabHelp },
    ...(canVote
      ? [{ id: VOTING_TAB_ID, label: en.roadmapVoting.tab, help: en.roadmapVoting.tabHelp }]
      : []),
  ];
};

/**
 * The Queue's tab row on a page that is not the Queue itself (My drafts, Prioritize): the fixed
 * first tabs, then the Queue's views in this person's order. A view tab goes back to the Queue on
 * it.
 */
export const QueueTabRow: React.FC<{
  active: string;
  scroll: boolean;
  /** The Filter / Sort / Search row (`RoadmapListBar`), drawn on its own row under the tabs. */
  toolbar?: React.ReactNode;
}> = ({ active, scroll, toolbar }) => {
  const navigate = useNavigate();
  const leads = useQueueLeadTabs();
  const { views } = useQueueTabOrder(DEFAULT_VIEW_IDS);
  const copy = en.roadmapV2;
  return (
    <div className="flex flex-col gap-2 border-b border-border-light px-4 py-2">
      <QueueTabs
        leads={leads}
        tabs={views.map(id => ({ id, label: copy.views[id] ?? id, help: copy.viewsHelp[id] }))}
        active={active}
        onSelect={id => {
          if (id === active) return;
          navigate(fixedTabRoute(id) ?? `${ROUTES.ROADMAP}?view=${encodeURIComponent(id)}`);
        }}
        scroll={scroll}
      />
      {toolbar}
    </div>
  );
};
