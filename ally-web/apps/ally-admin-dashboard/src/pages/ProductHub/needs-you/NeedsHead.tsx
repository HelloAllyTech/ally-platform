import React, { useState } from "react";

import { Link } from "react-router-dom";

import { needsHeadCopy as c, ownerDecisionCopy } from "../copy";
import { Button } from "../HubButton";
import { ACTION, type DecisionRow, TONE } from "./decisionRows";

import type { WaitingCard } from "./useWaitingCards";

/** A card that is answered right on the head card. */
export type InlineCard = Pick<WaitingCard, "id" | "node">;

const d = ownerDecisionCopy.decisions;

/** A kind that has no card of its own: it opens where the work is done (its page). */
const OpenCard: React.FC<{ row: DecisionRow; markSeen: (id: string) => void }> = ({
  row,
  markSeen,
}) => (
  <section
    data-testid="hub-decision-row"
    data-kind={row.kind}
    className="flex flex-col gap-2 border border-solid border-border-light bg-white p-5"
  >
    <span className={`self-start px-2 py-0.5 text-xs font-medium ${TONE[row.kind]}`}>
      {d.kinds[row.kind]}
    </span>
    <h2
      data-testid="hub-decision-title"
      className="m-0 text-base font-semibold text-typography-900"
    >
      {row.title}
    </h2>
    {row.meta && <p className="m-0 text-sm text-typography-700">{row.meta}</p>}
    {row.context && (
      <p data-testid="hub-decision-context" className="m-0 text-sm text-typography-900">
        {row.context}
      </p>
    )}
    {row.why && <p className="m-0 text-sm text-warning-600">{row.why}</p>}
    {row.hint && (
      <p data-testid="hub-decision-hint" className="m-0 text-xs text-typography-700">
        {row.hint}
      </p>
    )}
    {!!row.suggested?.length && (
      <div data-testid="hub-decision-suggested" className="flex flex-col gap-1.5">
        <p className="m-0 text-xs text-typography-700">{c.suggested}</p>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {row.suggested.map(s => (
            <li
              key={s}
              className="border border-solid border-border-light bg-gray-50 px-2.5 py-1 text-sm text-typography-900"
            >
              {s}
            </li>
          ))}
        </ul>
      </div>
    )}
    <Link
      to={row.to}
      onClick={row.seenId ? () => markSeen(row.seenId!) : undefined}
      className="mt-1 flex min-h-9 items-center self-start border border-solid border-primary-500 px-3.5 text-sm text-primary-500 no-underline hover:bg-primary-50"
    >
      {ACTION[row.kind]}
    </Link>
  </section>
);

/**
 * Decisions, for what existed before decision cards: the first thing that waits on me, as one card,
 * never a list (owner, 2026-12-19). A question, an "outside the bets" decision or a leader choice is
 * answered right here on its own card; every other kind (a product owner decision, work assigned
 * to me, edits to review, replies, ready, stuck, bugs, a draft's question) shows what it is and
 * opens where its work is done. Later sends the card to the back of the queue.
 */
export const NeedsHead: React.FC<{
  rows: DecisionRow[];
  /** The kinds that are answered in place. */
  inline: InlineCard[];
  markSeen: (id: string) => void;
}> = ({ rows, inline, markSeen }) => {
  const [later, setLater] = useState<string[]>([]);
  const ordered = [
    ...rows.filter(r => !later.includes(r.id)),
    ...later.flatMap(id => rows.filter(r => r.id === id)),
  ];
  const head = ordered[0];
  if (!head) return null;
  const card = inline.find(i => i.id === head.id);
  return (
    <div data-testid="needs-head" className="flex max-w-[860px] flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <p className="m-0 flex-1 text-xs text-typography-700">
          {c.position(ordered.length, d.kinds[head.kind])}
        </p>
        {ordered.length > 1 && (
          <Button
            kind="ghost"
            size="sm"
            onClick={() => setLater(l => [...l.filter(x => x !== head.id), head.id])}
          >
            {c.later}
          </Button>
        )}
      </div>
      {card ? card.node(false) : <OpenCard row={head} markSeen={markSeen} />}
    </div>
  );
};
