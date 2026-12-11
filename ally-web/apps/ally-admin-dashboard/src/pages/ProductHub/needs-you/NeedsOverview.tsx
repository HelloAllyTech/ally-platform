import React, { useEffect } from "react";

import { Link, useLocation, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubNeedsYou, useReadHubUpdatesMutation } from "@api/productHubNeedsYou";

import { decisionCardCopy as dc, needsYouCopy as c } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { useReadOne } from "./needsLocal";
import {
  MarkReadButton,
  NEEDS_DECISION_PARAM,
  NEEDS_QUESTION_PARAM,
  needsCardId,
  splitNeeds,
  updateHref,
} from "./NeedsQueue";
import { useWaitingCards } from "./useWaitingCards";

const age = (iso: string | null) => c.ago(iso).replace(" ago", "");

/**
 * Needs you with inline cards (board B): every waiting item is the shared decision card in place,
 * answerable here, newest first; nothing to open. A `?q=` or `?d=` link (the panel's rows, old
 * links) scrolls to its card and lights it, nothing more. An answered card folds to one line with
 * Undo for a moment [FP-1425], then leaves on the next visit; a send that fails brings the card
 * back [BL-0062]. Updates are one line each: the title goes to the idea or Opportunity, ✓ marks it
 * read in place, and Mark all read clears them. What only repeats a decision is folded into it.
 */
export const NeedsOverview: React.FC<{ data: HubNeedsYou; stale?: React.ReactNode }> = ({
  data,
  stale,
}) => {
  const [params] = useSearchParams();
  const { key: visit } = useLocation();
  const { userId: me } = useHubSignedIn();
  const { readIds, markRead } = useReadOne(me);
  const [readAll, readingAll] = useReadHubUpdatesMutation();
  const { updates } = splitNeeds(data);
  const lit = params.get(NEEDS_DECISION_PARAM) ?? params.get(NEEDS_QUESTION_PARAM);

  // A link to a card scrolls to it (board B: "links scroll to the card and highlight it").
  useEffect(() => {
    if (!lit) return;
    const el = document.getElementById(needsCardId(lit));
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [lit, visit]);

  // Answered cards fold here and their sends wait for Undo (shared with Home, board G).
  const { items, open, isAnswered, answeredLines } = useWaitingCards(data, "newest");
  const shownUpdates = updates.filter(u => !readIds.has(u.id));

  return (
    <div data-testid="needs-overview" className="flex max-w-[860px] flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="m-0 text-2xl font-light leading-8 text-typography-900">{c.title}</h1>
        <span className="text-base text-typography-700">{dc.needs.sub(open.length)}</span>
      </div>
      {stale}
      <div className="flex flex-col gap-3">
        {answeredLines}
        {items.map(i => (
          <div key={`${i.type}-${i.id}`} hidden={isAnswered(i.id)}>
            {i.node(lit === i.id)}
          </div>
        ))}
      </div>
      <section
        aria-label={c.updates}
        className="border border-solid border-border-light bg-white"
        data-testid="needs-updates"
      >
        <div className="flex items-center gap-2.5 px-4 py-2.5">
          <h2 className="m-0 flex-1 text-sm font-semibold text-typography-900">
            {dc.needs.updatesTitle(shownUpdates.length)}
          </h2>
          {shownUpdates.length > 0 && (
            <button
              type="button"
              disabled={readingAll.isLoading}
              className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50"
              onClick={() => {
                shownUpdates.forEach(u => markRead(u.id));
                void readAll()
                  .unwrap()
                  .catch(e => toast.error(hubErrorMessage(e, c.failed)));
              }}
            >
              {dc.needs.markAllRead}
            </button>
          )}
        </div>
        {shownUpdates.length === 0 ? (
          <p className="m-0 border-0 border-t border-solid border-border-light px-4 py-2.5 text-base text-typography-700">
            {c.noUpdates}
          </p>
        ) : (
          shownUpdates.map(u => {
            const to = updateHref(u);
            const words = (
              <span
                className={`break-words ${u.unread ? "font-medium" : ""}`}
                title={u.text}
                data-testid="needs-overview-update"
              >
                {u.text}
              </span>
            );
            return (
              <div
                key={u.id}
                className="flex items-center gap-3 border-0 border-t border-solid border-border-light px-4 py-2.5 text-base"
              >
                <span
                  aria-hidden
                  className={`size-2 shrink-0 rounded-full ${u.unread ? "bg-primary-500" : "bg-gray-300"}`}
                />
                <span className="min-w-0 flex-1 text-typography-900">
                  {to ? (
                    <Link to={to} className="text-typography-900 no-underline hover:underline">
                      {words}
                    </Link>
                  ) : (
                    words
                  )}
                </span>
                <span className="whitespace-nowrap text-xs text-typography-500">
                  {age(u.createdAt)}
                </span>
                <MarkReadButton size="md" onClick={() => markRead(u.id)} />
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
