import React, { useId, useState } from "react";

import { useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import {
  HUB_IDEA_STATES,
  type HubIdea,
  type HubIdeaState,
  useGetHubIdeasQuery,
} from "@api/productHubIdeas";
import { type HubPieceSummary, useGetHubPieceSummariesQuery } from "@api/productHubPieces";

import { homeCopy as c, oldRoadmapCopy, piecesCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { IdeaLink, IdeaStatusChip } from "./IdeaParts";

const ListState: React.FC<{
  loading: boolean;
  failed: boolean;
  empty: string;
  retry: () => void;
}> = ({ loading, failed, empty, retry }) => {
  if (loading)
    return (
      <div className="px-4 py-3">
        <InlineLoading />
      </div>
    );
  if (failed)
    return (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.listFailed}{" "}
        <button
          type="button"
          onClick={retry}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  return <p className="m-0 px-4 py-3 text-sm text-typography-700">{empty}</p>;
};

/**
 * One idea (canvas: IdeasPane): its title on one line, then its status chip and a quiet meta line
 * (type · area · from the old Roadmap). Once its pieces are set up, "n of m locked" takes the
 * status's place (chunk 05). The open idea is marked.
 */
const IdeaRow: React.FC<{
  idea: HubIdea;
  pieces?: HubPieceSummary;
  open: boolean;
  onNavigate?: () => void;
}> = ({ idea, pieces, open, onNavigate }) => {
  const meta = [
    idea.type?.name,
    idea.area,
    idea.fromOldRoadmap ? oldRoadmapCopy.fromOld(idea.fromOldRoadmap.code) : null,
  ].filter(Boolean);
  return (
    <li onClickCapture={onNavigate}>
      <IdeaLink
        idea={idea}
        className={`block border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-4 text-typography-900 no-underline ${
          open
            ? "border-primary-500 bg-[#edf5ff]"
            : "border-transparent bg-white hover:bg-[#f4f4f4]"
        }`}
      >
        <div className="truncate text-sm font-medium" title={idea.title}>
          {idea.title}
        </div>
        <div className="mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap">
          {pieces?.pinned ? (
            <span
              data-testid="idea-pieces-chip"
              className="whitespace-nowrap bg-[#defbe6] px-1.5 py-px text-xs text-[#0e6027]"
            >
              {piecesCopy.piecesChip(pieces.locked, pieces.needed)}
            </span>
          ) : (
            <IdeaStatusChip idea={idea} />
          )}
          {meta.length > 0 && (
            <span
              className="truncate text-xs text-typography-700"
              data-testid={idea.fromOldRoadmap ? "idea-from-old-roadmap" : undefined}
            >
              {meta.join(" · ")}
            </span>
          )}
        </div>
      </IdeaLink>
    </li>
  );
};

/**
 * All, then each state, each with how many (plan HP10), as one select beside the search (canvas:
 * My ideas), so the pane's width goes to the ideas rather than to a row of tabs.
 */
const StateFilter: React.FC<{
  value: HubIdeaState | null;
  counts: Record<string, number> | null;
  onChange: (state: HubIdeaState | null) => void;
}> = ({ value, counts, onChange }) => {
  const id = useId();
  const options: { key: HubIdeaState | null; label: string }[] = [
    { key: null, label: c.allStates },
    ...HUB_IDEA_STATES.map(s => ({ key: s, label: c.state[s] })),
  ];
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {c.stateFilter}
      </label>
      <select
        id={id}
        data-testid="idea-state-filter"
        value={value ?? ""}
        onChange={e => onChange((e.target.value || null) as HubIdeaState | null)}
        className="h-8 shrink-0 cursor-pointer border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] px-2 text-[13px] text-typography-900 outline-none focus:border-primary-500"
      >
        {options.map(o => {
          const n = counts?.[o.key ?? "all"];
          return (
            <option key={o.key ?? "all"} value={o.key ?? ""}>
              {n !== undefined ? `${o.label} · ${n}` : o.label}
            </option>
          );
        })}
      </select>
    </>
  );
};

/**
 * My ideas: the middle of the Hub's left panel on Ideas, an idea and Settings (canvas: IdeasPane;
 * plan HP10: ideas only). A search over titles and a state select with counts, then the list,
 * newest first. It fills the panel's height and scrolls on its own, so an idea is one click from
 * anywhere. New idea is the panel's first button.
 */
export const MyLists: React.FC<{ className?: string; onNavigate?: () => void }> = ({
  className = "",
  onNavigate,
}) => {
  const [state, setState] = useState<HubIdeaState | null>(null);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const { pathname } = useLocation();
  // Every idea, for the counts on the tabs; then the chosen state's rows. The current filter's
  // rows only: never the previous filter's while the new one loads.
  const all = useGetHubIdeasQuery(null);
  const ideas = useGetHubIdeasQuery(state);
  const counts = all.currentData
    ? Object.fromEntries([
        ["all", all.currentData.length],
        ...HUB_IDEA_STATES.map(s => [s, all.currentData!.filter(i => i.state === s).length]),
      ])
    : null;
  const q = query.trim().toLowerCase();
  const rows = ideas.currentData?.filter(i => !q || i.title.toLowerCase().includes(q));
  const summaries = useGetHubPieceSummariesQuery();
  const piecesOf = new Map((summaries.data ?? []).map(s => [s.ideaId, s]));

  let body: React.ReactNode;
  if (rows?.length) {
    body = (
      <ul className="m-0 list-none px-0 py-1">
        {rows.map(idea => (
          <IdeaRow
            key={idea.id}
            idea={idea}
            pieces={piecesOf.get(idea.id)}
            open={pathname === hubPath.idea(idea.id)}
            onNavigate={onNavigate}
          />
        ))}
      </ul>
    );
  } else if (q && ideas.currentData?.length) {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.noMatch(query.trim())}</p>;
  } else {
    body = (
      <ListState
        loading={!ideas.currentData && ideas.isFetching}
        failed={ideas.isError}
        empty={state ? c.noIdeasInState[state] : c.noIdeas}
        retry={() => void ideas.refetch()}
      />
    );
  }

  return (
    <section
      data-testid="my-ideas"
      aria-label={c.myIdeas}
      className={`flex min-h-0 min-w-0 flex-1 flex-col bg-white ${className}`}
    >
      <h2 className="m-0 shrink-0 px-[18px] pb-2 pt-3.5 text-xs font-semibold text-typography-700">
        {c.myIdeas}
      </h2>
      <div className="flex shrink-0 gap-2 border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <label htmlFor={searchId} className="sr-only">
          {c.search}
        </label>
        <input
          id={searchId}
          type="search"
          value={query}
          placeholder={c.searchPlaceholder}
          onChange={e => setQuery(e.target.value)}
          className="h-8 min-w-0 flex-1 border-0 border-b border-solid border-[#8d8d8d] bg-[#f4f4f4] px-3 text-[13px] text-typography-900 outline-none focus:border-primary-500"
        />
        <StateFilter value={state} counts={counts} onChange={setState} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {body}
        {state === "not_started" && !!rows?.length && (
          <p className="m-0 border-t border-border-light px-4 pb-4 pt-3 text-[13px] text-typography-700">
            {c.notStartedHint}
          </p>
        )}
      </div>
    </section>
  );
};
