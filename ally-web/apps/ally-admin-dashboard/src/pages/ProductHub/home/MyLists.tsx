import React, { useId, useState } from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import {
  HUB_IDEA_STATES,
  type HubIdea,
  type HubIdeaState,
  useGetHubIdeasQuery,
} from "@api/productHubIdeas";
import { type HubPieceSummary, useGetHubPieceSummariesQuery } from "@api/productHubPieces";

import { homeCopy as c, piecesCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { IdeaLink, IdeaStatusChip } from "./IdeaParts";

const tag =
  "max-w-[45%] truncate whitespace-nowrap bg-[#f4f4f4] px-1.5 py-px text-xs text-typography-700";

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
 * One idea: its title on one line, then its status, type and area on one line. Once its pieces are
 * set up, "n of m locked" takes the status's place (chunk 05). The open idea is marked.
 */
const IdeaRow: React.FC<{ idea: HubIdea; pieces?: HubPieceSummary; open: boolean }> = ({
  idea,
  pieces,
  open,
}) => (
  <li>
    <IdeaLink
      idea={idea}
      className={`block border-l-[3px] px-4 py-2.5 text-typography-900 no-underline ${
        open ? "border-primary-500 bg-primary-50" : "border-transparent hover:bg-[#f4f4f4]"
      }`}
    >
      <div className="truncate text-sm font-medium" title={idea.title}>
        {idea.title}
      </div>
      <div className="mt-1 flex items-center gap-1.5 overflow-hidden">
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
        {idea.type && <span className={tag}>{idea.type.name}</span>}
        {idea.area && <span className={tag}>{idea.area}</span>}
      </div>
    </IdeaLink>
  </li>
);

/**
 * All, then each state, each with how many (plan HP10). Underlined tabs in one row; on a narrow
 * pane the row scrolls sideways rather than wrapping. The count is not part of the button's name.
 */
const StateFilter: React.FC<{
  value: HubIdeaState | null;
  counts: Record<string, number> | null;
  onChange: (state: HubIdeaState | null) => void;
}> = ({ value, counts, onChange }) => {
  const options: { key: HubIdeaState | null; label: string }[] = [
    { key: null, label: c.allStates },
    ...HUB_IDEA_STATES.map(s => ({ key: s, label: c.state[s] })),
  ];
  return (
    <div
      role="group"
      aria-label={c.stateFilter}
      data-testid="idea-state-filter"
      className="flex shrink-0 overflow-x-auto whitespace-nowrap border-b border-border-light px-2.5 [scrollbar-width:none]"
    >
      {options.map(o => {
        const on = value === o.key;
        const n = counts?.[o.key ?? "all"];
        return (
          <button
            key={o.key ?? "all"}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={`relative shrink-0 border-0 bg-transparent px-1.5 py-2 text-[13px] ${
              on
                ? "font-medium text-typography-900"
                : "text-typography-700 hover:text-typography-900"
            }`}
          >
            {o.label}
            {n !== undefined && (
              <span aria-hidden className="ml-0.5 text-xs text-typography-700">
                {n}
              </span>
            )}
            {on && (
              <span className="absolute inset-x-0.5 bottom-0 h-0.5 bg-primary-500" aria-hidden />
            )}
          </button>
        );
      })}
    </div>
  );
};

/**
 * My ideas: the Hub's left pane, beside whatever is open (plan HP10: ideas only). A New idea
 * button, a search over titles, the state tabs with counts, then the list, newest first. It fills
 * the pane's height and scrolls on its own, so an idea is one click from anywhere in the list.
 */
export const MyLists: React.FC<{ className?: string }> = ({ className = "" }) => {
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
      <ul className="m-0 list-none py-1 pl-0 pr-0">
        {rows.map(idea => (
          <IdeaRow
            key={idea.id}
            idea={idea}
            pieces={piecesOf.get(idea.id)}
            open={pathname === hubPath.idea(idea.id)}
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
      className={`flex min-h-0 min-w-0 flex-col bg-white ${className}`}
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-3">
        <h2 className="m-0 flex-1 text-base font-semibold text-typography-900">{c.myIdeas}</h2>
        <Link
          to={hubPath.home()}
          className="inline-flex h-8 items-center bg-primary-500 px-3 text-[13px] text-white no-underline hover:bg-primary-600"
        >
          + {c.newIdea}
        </Link>
      </div>
      <div className="shrink-0 px-4 pb-2">
        <label htmlFor={searchId} className="sr-only">
          {c.search}
        </label>
        <input
          id={searchId}
          type="search"
          value={query}
          placeholder={c.searchPlaceholder}
          onChange={e => setQuery(e.target.value)}
          className="h-8 w-full border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] px-3 text-sm text-typography-900 outline-none focus:border-primary-500"
        />
      </div>
      <StateFilter value={state} counts={counts} onChange={setState} />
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
