import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useGetHubNoteQuery, useWithdrawHubNoteMutation } from "@api/productHubNotes";

import { shortDateTime } from "../copy";
import { Button } from "../HubButton";
import { HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { captureCopy } from "./captureCopy";
import { NoteJourney } from "./NoteJourney";

const c = captureCopy.note;

/**
 * A note, opened from Home's feed (12-22: anyone's) or Recent chats: read-only, with who posted it
 * and when, and under it what happened to it since (12-24, `NoteJourney`). There is no Edit: a revised thought is a new note. Its
 * author may withdraw one posted by mistake; the confirmation says what that does with the words
 * [FP-1743]: hidden from everyone, never changed.
 */
export const NotePage: React.FC = () => {
  const { id = "" } = useParams();
  const { data: note, isLoading, isError } = useGetHubNoteQuery(id, { skip: !id });
  const [withdraw, { isLoading: withdrawing }] = useWithdrawHubNoteMutation();
  const [confirming, setConfirming] = useState(false);

  // An older ally-be sends no `canWithdraw`; it only served your own notes.
  const canWithdraw = !!note && !note.withdrawnAt && (note.canWithdraw ?? note.mine !== false);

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
        <Link to={hubPath.home()} className="self-start text-sm text-primary-500 no-underline">
          ‹ {c.back}
        </Link>
        {isLoading ? (
          <HubLoadingLine label={c.loading} />
        ) : isError || !note ? (
          <p className="m-0 text-sm text-typography-700">{c.notFound}</p>
        ) : (
          <>
            <article
              aria-label={c.tag}
              className="flex flex-col gap-4 border border-solid border-border-light bg-white px-5 py-5 md:px-7 md:py-6"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="bg-background-tertiary px-2 py-0.5 text-xs text-typography-900">
                  {c.tag}
                </span>
                <span className="text-sm text-typography-700">
                  {c.by(
                    note.mine ? "You" : note.authorName,
                    shortDateTime(note.createdAt) ?? "",
                    note.input,
                  )}
                </span>
                <span className="flex-1" />
                {canWithdraw && !confirming && (
                  <Button kind="ghost" size="sm" onClick={() => setConfirming(true)}>
                    {c.withdraw}
                  </Button>
                )}
              </div>
              <p className="m-0 whitespace-pre-wrap break-words text-lg leading-relaxed text-typography-900">
                {note.body}
              </p>
              {confirming && canWithdraw && (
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
                  <Button kind="ghost" size="sm" onClick={() => setConfirming(false)}>
                    {c.cancel}
                  </Button>
                </div>
              )}
              <p className="m-0 text-xs text-typography-700">
                {note.withdrawnAt ? c.withdrawn : c.immutable}
              </p>
            </article>
            {!note.withdrawnAt && <NoteJourney note={note} />}
          </>
        )}
      </div>
    </main>
  );
};
