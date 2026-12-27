import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useGetHubNoteQuery, useWithdrawHubNoteMutation } from "@api/productHubNotes";

import { shortDateTime } from "../copy";
import { HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { captureCopy } from "./captureCopy";
import { planSummary, planTitle } from "./noteFeedView";
import { NoteJourney } from "./NoteJourney";

const c = captureCopy.note;

/**
 * Where a saved plan's file is: the plans branch of the private repository (ally-be
 * `PLAN_SOURCE`). The link opens only for someone who can read that repository.
 */
const planUrl = (path: string) =>
  `https://github.com/HelloAllyTech/ally-private/blob/plans/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

/**
 * A note, opened from Home's feed (12-22: anyone's) or Recent chats: read-only, with who posted it
 * and when, and under it what happened to it since (12-24, `NoteJourney`). There is no Edit: a revised thought is a new note. Its
 * author may withdraw one posted by mistake; the confirmation says what that does with the words
 * [FP-1743]: hidden from everyone, never changed. A plan saved from Claude Code (12-23) opens here
 * too, tagged Plan: its title, then the summary the Hub agent reads, with a link to the whole plan.
 */
export const NotePage: React.FC = () => {
  const { id = "" } = useParams();
  const { data: note, isLoading, isError } = useGetHubNoteQuery(id, { skip: !id });
  const [withdraw, { isLoading: withdrawing }] = useWithdrawHubNoteMutation();
  const [confirming, setConfirming] = useState(false);
  const plan = note?.input === "plan";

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
              aria-label={plan ? c.planTag : c.tag}
              className="flex flex-col gap-4 border border-solid border-border-light bg-white px-5 py-5 md:px-7 md:py-6"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="bg-background-tertiary px-2 py-0.5 text-xs text-typography-900">
                  {plan ? c.planTag : c.tag}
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
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                    {c.withdraw}
                  </Button>
                )}
              </div>
              {plan && (
                <h1 className="m-0 break-words font-serif text-xl font-normal leading-[1.3] text-typography-900">
                  {planTitle(note.body)}
                </h1>
              )}
              <p className="m-0 whitespace-pre-wrap break-words text-lg leading-relaxed text-typography-900">
                {/* A plan's title is the heading above, so its words are the summary alone. */}
                {plan ? planSummary(note.body) : note.body}
              </p>
              {plan && (
                <p data-testid="hub-note-plan" className="m-0 text-sm text-typography-700">
                  {c.planAbout}
                  {note.planPath && (
                    <>
                      {" "}
                      <a
                        href={planUrl(note.planPath)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-500"
                      >
                        {c.planOpen}
                      </a>
                    </>
                  )}
                </p>
              )}
              {confirming && canWithdraw && (
                <div
                  role="alertdialog"
                  aria-label={c.withdraw}
                  className="flex flex-wrap items-center gap-3 border border-solid border-border-light bg-background-secondary px-4 py-3 text-sm"
                >
                  <span className="min-w-0 flex-1">{c.confirm}</span>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={withdrawing}
                    onClick={() => void onWithdraw()}
                  >
                    {withdrawing ? c.withdrawing : c.withdraw}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                    {c.cancel}
                  </Button>
                </div>
              )}
              <p className="m-0 text-xs text-typography-700">
                {note.withdrawnAt ? c.withdrawn : plan ? c.planImmutable : c.immutable}
              </p>
            </article>
            {!note.withdrawnAt && <NoteJourney note={note} />}
          </>
        )}
      </div>
    </main>
  );
};
