import React from "react";

import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import { type HubIdea, useGetHubIdeasQuery, useHubIdeaActionMutation } from "@api/productHubIdeas";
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

const NoteRow: React.FC<{ note: HubIdea }> = ({ note }) => {
  const [act, { isLoading }] = useHubIdeaActionMutation();
  const interview = async () => {
    try {
      await act({ id: note.id, action: "start-interview" }).unwrap();
      toast.success(c.interviewsSoon);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.actionFailed));
    }
  };
  return (
    <li className="flex items-center justify-between gap-3 border-t border-border-light px-4 py-3">
      <IdeaLink
        idea={note}
        className="min-w-0 truncate text-sm text-typography-900 no-underline hover:underline"
      >
        {note.title}
      </IdeaLink>
      <button
        type="button"
        disabled={isLoading}
        onClick={() => void interview()}
        className="shrink-0 border-0 bg-transparent p-0 text-[13px] text-primary-500 hover:underline disabled:opacity-50"
      >
        {c.interview}
      </button>
    </li>
  );
};

/** My ideas and My notes, newest first (right column; under the conversation on a phone). */
export const MyLists: React.FC = () => {
  const ideas = useGetHubIdeasQuery("idea");
  const notes = useGetHubIdeasQuery("note");
  const summaries = useGetHubPieceSummariesQuery();
  const piecesOf = new Map((summaries.data ?? []).map(s => [s.ideaId, s]));
  return (
    <aside className="flex w-full min-w-0 flex-col gap-6 pb-8 md:w-[340px] md:shrink-0 lg:w-[380px]">
      <section className="border border-border-light bg-white" data-testid="my-ideas">
        <h2 className="m-0 px-4 pb-2 pt-4 text-base font-semibold text-typography-900">
          {c.myIdeas}
        </h2>
        {ideas.data?.length ? (
          <ul className="m-0 list-none p-0">
            {ideas.data.map(idea => (
              <IdeaRow key={idea.id} idea={idea} pieces={piecesOf.get(idea.id)} />
            ))}
          </ul>
        ) : (
          <ListState
            loading={ideas.isLoading}
            failed={ideas.isError}
            empty={c.noIdeas}
            retry={() => void ideas.refetch()}
          />
        )}
      </section>
      <section className="border border-border-light bg-white" data-testid="my-notes">
        <h2 className="m-0 px-4 pb-2 pt-4 text-base font-semibold text-typography-900">
          {c.myNotes}
        </h2>
        {notes.data?.length ? (
          <>
            <ul className="m-0 list-none p-0">
              {notes.data.map(note => (
                <NoteRow key={note.id} note={note} />
              ))}
            </ul>
            <p className="m-0 border-t border-border-light px-4 pb-4 pt-3 text-[13px] text-typography-700">
              {c.notesHint}
            </p>
          </>
        ) : (
          <ListState
            loading={notes.isLoading}
            failed={notes.isError}
            empty={c.noNotes}
            retry={() => void notes.refetch()}
          />
        )}
      </section>
    </aside>
  );
};
