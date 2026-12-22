import React, { useState } from "react";

import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useGetHubNoteQuery, useWithdrawHubNoteMutation } from "@api/productHubNotes";

import { shortDateTime } from "../copy";
import { Button } from "../HubButton";
import { HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { captureCopy } from "./captureCopy";

const c = captureCopy.note;

/**
 * A note, opened from the feed (12-22: anyone's) or Recent chats (12-15; canvas › Home & capture › "A note opened from Recent"):
 * read-only, with who posted it and when. There is no Edit: a revised thought is a new note. Its
 * author may withdraw one posted by mistake; the confirmation says what that does with the words
 * [FP-1743]: hidden from everyone, never changed.
 */
export const NotePage: React.FC = () => {
  const { id = "" } = useParams();
  // Opened from the feed: back to it, still on the person it was filtered to.
  const from = (useLocation().state as { notesFrom?: string } | null)?.notesFrom;
  const { data: note, isLoading, isError } = useGetHubNoteQuery(id, { skip: !id });
  const [withdraw, { isLoading: withdrawing }] = useWithdrawHubNoteMutation();
  const [confirming, setConfirming] = useState(false);

  const onWithdraw = async () => {
    try {
      await withdraw(id).unwrap();
      setConfirming(false);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.withdrawFailed));
    }
  };

  return (
    <main
      data-testid="hub-note-page"
      className="h-full overflow-y-auto bg-background-secondary px-4 py-6 md:px-6 md:py-10"
    >
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-4">
        <Link to={hubPath.notes(from)} className="self-start text-sm text-primary-500 no-underline">
          ‹ {c.back}
        </Link>
        {isLoading ? (
          <HubLoadingLine label={c.loading} />
        ) : isError || !note ? (
          <p className="m-0 text-sm text-typography-700">{c.notFound}</p>
        ) : (
          <article
            aria-labelledby="hub-note-title"
            className="flex flex-col gap-4 border border-solid border-border-light bg-white px-5 py-5 md:px-7 md:py-6"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="bg-background-tertiary px-2 py-0.5 text-xs text-typography-900">
                {c.tag}
              </span>
              <span className="text-sm text-typography-700">
                {c.by(note.authorName, shortDateTime(note.createdAt) ?? "", note.input)}
              </span>
              <span className="flex-1" />
              {note.mine !== false && !note.withdrawnAt && !confirming && (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="min-h-8 cursor-pointer border border-solid border-gray-500 bg-white px-3 text-sm text-typography-900 hover:bg-gray-100"
                >
                  {c.withdraw}
                </button>
              )}
            </div>
            <h1
              id="hub-note-title"
              className="m-0 break-words font-serif text-xl font-normal text-typography-900 md:text-2xl"
            >
              {note.title}
            </h1>
            <p className="m-0 whitespace-pre-wrap break-words text-md leading-relaxed text-typography-900">
              {note.body}
            </p>
            {confirming && !note.withdrawnAt && (
              <div
                role="alertdialog"
                aria-label={c.withdraw}
                className="flex flex-wrap items-center gap-3 border border-solid border-border-light bg-background-secondary px-4 py-3 text-sm"
              >
                <span className="min-w-0 flex-1">{c.confirm}</span>
                <Button
                  kind="primary"
                  size="sm"
                  disabled={withdrawing}
                  onClick={() => void onWithdraw()}
                >
                  {withdrawing ? c.withdrawing : c.withdraw}
                </Button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="min-h-8 cursor-pointer border-0 bg-transparent px-2 text-sm text-primary-500"
                >
                  {c.cancel}
                </button>
              </div>
            )}
            <div className="border-0 border-t border-solid border-border-light pt-3 text-sm text-typography-700">
              {note.withdrawnAt ? c.withdrawn : c.immutable}
            </div>
          </article>
        )}
      </div>
    </main>
  );
};
