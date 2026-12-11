import React from "react";

import { Link } from "react-router-dom";

import type { HubNeedsYou } from "@api/productHubNeedsYou";

import { homeCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { splitNeeds } from "../needs-you/NeedsQueue";
import { useWaitingCards } from "../needs-you/useWaitingCards";

const c = homeCopy.waitingCards;

/** How many waiting cards a fresh Home shows before "N more waiting · Needs you ›" (board G). */
export const HOME_CARDS = 3;

/** Questions and decisions waiting on me (never updates): what the cards and the line count. */
export const waitingCount = (data: HubNeedsYou | undefined): number =>
  data
    ? data.items.length + (data.betDecisions?.length ?? 0) + splitNeeds(data).decisions.length
    : 0;

/**
 * A fresh Home's middle (board G, 10 Dec): what waits on you as the same cards Needs you shows,
 * answerable in place, oldest first, at most three, then "N more waiting · Needs you ›". An
 * answered card folds to "✓ Answered: … · Undo" (Undo for `UNDO_MS`, then the line stays without
 * it) and the next waiting one moves up into the three. The folded lines last while this is on
 * screen; HubHome takes it away once the conversation starts.
 */
export const HomeWaiting: React.FC<{ data: HubNeedsYou }> = ({ data }) => {
  const { items, open, isAnswered, answeredLines } = useWaitingCards(data, "oldest");
  const shown = new Set(open.slice(0, HOME_CARDS).map(i => i.id));
  const more = open.length - shown.size;
  return (
    <section aria-label={c.label} data-testid="home-waiting" className="flex w-full flex-col gap-3">
      {answeredLines}
      {/* An answered card stays mounted (hidden) so Undo brings it back as it was. */}
      {items
        .filter(i => shown.has(i.id) || isAnswered(i.id))
        .map(i => (
          <div key={`${i.type}-${i.id}`} hidden={isAnswered(i.id)}>
            {i.node(false)}
          </div>
        ))}
      {more > 0 && (
        <div
          data-testid="home-waiting-more"
          className="flex items-baseline justify-between px-0.5 py-0.5 text-[13px]"
        >
          <span className="text-typography-700">{c.more(more)}</span>
          <Link to={hubPath.needsYou()} className="text-primary-500">
            {c.toNeedsYou}
          </Link>
        </div>
      )}
    </section>
  );
};
