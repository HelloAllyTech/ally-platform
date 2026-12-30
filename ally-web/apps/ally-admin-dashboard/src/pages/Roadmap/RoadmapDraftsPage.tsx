import React, { useMemo, useState } from "react";

import { MotionConfig } from "framer-motion";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Button, Skeleton } from "@ally-ui-mono/design-system";
import type { FilterSectionConfig } from "@components/types";
import { ROUTES, en } from "@constants";

import { useCreateRoadmapDraftMutation, useGetRoadmapDraftsQuery } from "../../api/roadmapV2Flow";
import { useReducedMotionPreference } from "../../motion";
import { IdeaView } from "./components/IdeaView";
import { DRAFTS_TAB_ID, QueueTabRow } from "./components/QueueLeadTabs";
import {
  ListBarFilter,
  ListBarFilterState,
  ListBarSearchField,
  ListBarSort,
  RoadmapListBar,
} from "./components/RoadmapListBar";
import { DraftList } from "./drafts/DraftList";
import { useCanFileIdeas } from "./hooks/useCanFileIdeas";
import { useKeyboardInset } from "./hooks/useVisualViewport";
import {
  DEFAULT_DRAFT_LIST,
  DRAFT_SORTS,
  DraftListState,
  DraftSort,
  applyDraftList,
  draftAuthors,
  isDraftListNarrowed,
} from "./utils/draftList";
import { RoadmapBottomBar } from "../Builder/roadmap/components/RoadmapBottomBar";
import { RoadmapTopNav } from "../Builder/roadmap/components/RoadmapTopNav";
import { TransferInbox } from "../Opportunity/components/TransferControls";
import { hasReadingPane, useRoadmapBreakpoint } from "../Opportunity/hooks/useRoadmapBreakpoint";

/**
 * `/roadmap/drafts` — Drafts, as an inbox like To build and Building (§4.4): the drafts in a list
 * on the left, the one you pick open on the right, where you write it. Start new draft makes the
 * card at once: an empty draft with its code, as a row in the list and open beside it, with the
 * box to write in docked at the bottom (the mic is in it, off until you press it). Pressing it
 * again while an empty draft of yours is still empty opens that one instead of piling up blanks.
 * The Filter / Sort / Search row under the tabs
 * is the same row as every tab has. Nothing archives or deletes a draft on a timer (the 30/60-day
 * sweep was retired 2026-12-03): you put your own away with Archive, and it is then under the
 * Archived tab. Without room for a pane (phone, tablet) a row opens the draft's own page.
 */
export const RoadmapDraftsPage: React.FC = () => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2;
  const navigate = useNavigate();
  const breakpoint = useRoadmapBreakpoint();
  const isPhone = breakpoint === "phone";
  const touch = !hasReadingPane(breakpoint);
  const withPane = hasReadingPane(breakpoint);
  const canFile = useCanFileIdeas();
  const [params, setParams] = useSearchParams();
  const selected = withPane ? params.get("open") : null;
  const [createDraft, { isLoading: starting }] = useCreateRoadmapDraftMutation();

  const { data, isLoading, isError, refetch } = useGetRoadmapDraftsQuery();
  const keyboardInset = useKeyboardInset();
  const rows = useMemo(
    () => (Array.isArray(data?.drafts) ? data!.drafts.filter(r => !r.archivedAt) : []),
    [data],
  );

  // Filter, Sort and Search: the row every tab has, working here on the drafts in the list.
  const [list, setList] = useState<DraftListState>(DEFAULT_DRAFT_LIST);
  const shown = useMemo(() => applyDraftList(rows, list), [rows, list]);
  const narrowed = isDraftListNarrowed(list);
  const d = copy.drafts;
  const sections = useMemo<FilterSectionConfig<ListBarFilterState>[]>(
    () => [
      { id: "author", label: d.filter.author, options: draftAuthors(rows) },
      {
        id: "flags",
        label: d.filter.flags,
        options: [
          { value: "mine", label: d.filter.mine },
          { value: "ready", label: d.filter.ready },
          { value: "handover", label: d.filter.handover },
        ],
      },
    ],
    [rows, d.filter],
  );

  const openDraft = (code: string) => {
    if (withPane) setParams({ open: code }, { replace: false });
    else navigate(ROUTES.ROADMAP_IDEA(code));
  };
  const startDraft = async () => {
    if (starting) return;
    // The card exists the moment you ask: an empty draft of yours is reused, else a new one is made.
    const empty = rows.find(r => r.blank && r.mine !== false);
    let code = empty?.code;
    if (!code) {
      try {
        code = (await createDraft({ blank: true }).unwrap()).code;
      } catch {
        toast.error(d.startNewFailed);
        return;
      }
    }
    openDraft(code);
  };

  const toolbar = (
    <RoadmapListBar
      filter={
        <ListBarFilter
          sections={sections}
          value={list.filter}
          onChange={filter => setList(prev => ({ ...prev, filter }))}
        />
      }
      sort={
        <ListBarSort
          id="roadmap-drafts-sort"
          label={d.sort.label}
          value={list.sort}
          options={DRAFT_SORTS.map(option => ({
            value: option,
            label: d.sort.by(d.sort.options[option]),
          }))}
          onChange={sort => setList(prev => ({ ...prev, sort: sort as DraftSort }))}
        />
      }
      search={
        <ListBarSearchField
          value={list.search}
          onChange={search => setList(prev => ({ ...prev, search }))}
          label={d.searchLabel}
          placeholder={d.searchPlaceholder}
        />
      }
    />
  );

  const listColumn = (
    <div className="flex min-h-0 flex-1 flex-col">
      {canFile && (
        <div className="flex items-center border-b border-border-light px-4 py-2">
          {/* Starts a draft: a new row now, and the draft open beside the list. */}
          <Button variant="primary" size="sm" disabled={starting} onClick={() => void startDraft()}>
            {d.startNew}
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <ul aria-busy="true" className="m-0 list-none p-0">
            {[0, 1, 2].map(i => (
              <li key={i} className="border-b border-border-light px-6 py-3">
                <div className="w-1/2">
                  <Skeleton lines={1} />
                </div>
                <div className="w-1/4">
                  <Skeleton lines={1} />
                </div>
              </li>
            ))}
          </ul>
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 p-6" role="alert">
            <p className="text-sm text-typography-primary">{d.loadError}</p>
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              {copy.retry}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <p className="m-0 text-sm text-typography-secondary">{d.empty}</p>
          </div>
        ) : shown.length === 0 && narrowed ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <p className="m-0 text-sm text-typography-primary">{d.noMatches}</p>
            <Button variant="secondary" size="sm" onClick={() => setList(DEFAULT_DRAFT_LIST)}>
              {copy.filter.clear}
            </Button>
          </div>
        ) : (
          <DraftList
            rows={shown}
            touch={touch}
            selected={selected}
            onOpen={openDraft}
            // It is under Archived now: the pane has nothing to show for it.
            onArchived={code => selected === code && setParams({}, { replace: true })}
          />
        )}
        {isPhone && <div className="h-20" aria-hidden />}
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <div className="flex h-full min-h-0 flex-col bg-white">
        {isPhone && <RoadmapTopNav phone />}

        {/* Drafts is the first tab of the Queue's tab row; the other tabs go back to the Queue. */}
        <QueueTabRow active={DRAFTS_TAB_ID} scroll={touch} toolbar={toolbar} />

        {/* Drafts are shared, one author each: say so above the list, every time. */}
        <p
          role="note"
          className="m-0 border-b border-primary-200 bg-primary-50 px-4 py-2 text-sm text-typography-900"
        >
          {copy.drafts.intro}
        </p>
        {/* Older hand-overs of drafts still waiting for you to accept. */}
        <TransferInbox subject="draft" />

        {withPane ? (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(320px,2fr)_3fr]">
            <div className="flex min-h-0 flex-col border-r border-border-light">{listColumn}</div>
            <div className="flex min-h-0 flex-col overflow-hidden">
              {selected ? (
                // The draft's card scrolls inside itself: its box to write in stays at the bottom.
                // IdeaView shows the draft while it is one and the idea once it is submitted, so
                // Submit hands over in place instead of leaving a sealed draft.
                <IdeaView
                  key={selected}
                  code={selected}
                  mode="pane"
                  breakpoint={breakpoint}
                  onClose={() => setParams({}, { replace: true })}
                />
              ) : (
                <p className="p-6 text-sm text-typography-secondary">{d.paneEmpty}</p>
              )}
            </div>
          </div>
        ) : (
          listColumn
        )}
        {isPhone && <RoadmapBottomBar hidden={keyboardInset > 0} active="drafts" />}
      </div>
    </MotionConfig>
  );
};
