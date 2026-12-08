import React, { useState } from "react";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import {
  HUB_IDEA_STATES,
  type HubIdea,
  type HubIdeaState,
  useGetHubIdeasQuery,
} from "@api/productHubIdeas";
import { type HubPieceSummary, useGetHubPieceSummariesQuery } from "@api/productHubPieces";

import { homeCopy as c, piecesCopy } from "../copy";
import { IdeaLink, IdeaStatusChip } from "./IdeaParts";

const tag = "whitespace-nowrap bg-[#f4f4f4] px-2 py-0.5 text-xs text-typography-700";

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
      <p className="m-0 border-t border-border-light px-4 py-3 text-sm text-typography-700">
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
  return (
    <p className="m-0 border-t border-border-light px-4 py-3 text-sm text-typography-700">
      {empty}
    </p>
  );
};

/** Once its pieces are set up, an idea shows "n of m locked" in place of its status (chunk 05). */
const IdeaRow: React.FC<{ idea: HubIdea; pieces?: HubPieceSummary }> = ({ idea, pieces }) => (
  <li className="border-t border-border-light">
    <IdeaLink
      idea={idea}
      className="block px-4 py-3 text-typography-900 no-underline hover:bg-[#f4f4f4]"
    >
      <div className="truncate text-sm font-medium">{idea.title}</div>
      <div className="mt-2 flex gap-1.5 overflow-hidden">
        {pieces?.pinned ? (
          <span
            data-testid="idea-pieces-chip"
            className="whitespace-nowrap bg-[#defbe6] px-2 py-0.5 text-xs text-[#0e6027]"
          >
            {piecesCopy.piecesChip(pieces.locked, pieces.needed)}
          </span>
        ) : (
          <IdeaStatusChip idea={idea} />
        )}
        {idea.type && <span className={tag}>{idea.type.name}</span>}
        {idea.area && <span className={`${tag} truncate`}>{idea.area}</span>}
      </div>
    </IdeaLink>
  </li>
);

/** All, then each state (plan HP10). One row of buttons that scrolls sideways on a phone, never wraps. */
const StateFilter: React.FC<{
  value: HubIdeaState | null;
  onChange: (state: HubIdeaState | null) => void;
}> = ({ value, onChange }) => {
  const options: { key: HubIdeaState | null; label: string }[] = [
    { key: null, label: c.allStates },
    ...HUB_IDEA_STATES.map(s => ({ key: s, label: c.state[s] })),
  ];
  return (
    <div
      role="group"
      aria-label={c.stateFilter}
      data-testid="idea-state-filter"
      className="flex gap-1.5 overflow-x-auto whitespace-nowrap px-4 pb-3"
    >
      {options.map(o => {
        const on = value === o.key;
        return (
          <button
            key={o.key ?? "all"}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={`shrink-0 border px-2.5 py-1 text-xs ${
              on
                ? "border-primary-500 bg-primary-500 text-white"
                : "border-border-light bg-white text-typography-700 hover:bg-[#f4f4f4]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
};

/**
 * My ideas, newest first, with a state filter (right column; under the conversation on a phone).
 * Ideas only since plan HP10: what were notes are Not started ideas.
 */
export const MyLists: React.FC = () => {
  const [state, setState] = useState<HubIdeaState | null>(null);
  const ideas = useGetHubIdeasQuery(state);
  // The current filter's rows only: never the previous filter's while the new one loads.
  const rows = ideas.currentData;
  const summaries = useGetHubPieceSummariesQuery();
  const piecesOf = new Map((summaries.data ?? []).map(s => [s.ideaId, s]));
  return (
    <aside className="flex w-full min-w-0 flex-col gap-6 pb-8 md:w-[340px] md:shrink-0 lg:w-[380px]">
      <section className="border border-border-light bg-white" data-testid="my-ideas">
        <h2 className="m-0 px-4 pb-2 pt-4 text-base font-semibold text-typography-900">
          {c.myIdeas}
        </h2>
        <StateFilter value={state} onChange={setState} />
        {rows?.length ? (
          <>
            <ul className="m-0 list-none p-0">
              {rows.map(idea => (
                <IdeaRow key={idea.id} idea={idea} pieces={piecesOf.get(idea.id)} />
              ))}
            </ul>
            {state === "not_started" && (
              <p className="m-0 border-t border-border-light px-4 pb-4 pt-3 text-[13px] text-typography-700">
                {c.notStartedHint}
              </p>
            )}
          </>
        ) : (
          <ListState
            loading={!rows && ideas.isFetching}
            failed={ideas.isError}
            empty={state ? c.noIdeasInState[state] : c.noIdeas}
            retry={() => void ideas.refetch()}
          />
        )}
      </section>
    </aside>
  );
};
