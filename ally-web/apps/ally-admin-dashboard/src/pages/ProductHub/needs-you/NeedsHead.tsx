import React, { useState } from "react";

import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { CardLabelled } from "../components/DecisionCard";
import { needsHeadCopy as c, ownerDecisionCopy } from "../copy";
import { Button } from "../HubButton";
import { ACTION, cardTag, DECISIONS_TAG_PARAM, type DecisionRow } from "./decisionRows";
import { DraftWithQuestions } from "./DraftWithQuestions";
import { DraftAcceptDialog, DraftRejectDialog } from "./GeneratedDraftPage";
import { OwnerAcceptDialog, OwnerRejectDialog } from "./OwnerDecisionPage";

import type { WaitingCard } from "./useWaitingCards";

/** A card that is answered right on the head card. */
export type InlineCard = Pick<WaitingCard, "id" | "node">;

const d = ownerDecisionCopy.decisions;

/** 12-24 (owner): an Opportunity is decided on its card; Context opens the full page. */
const DecideHere: React.FC<{ to: string; decide: NonNullable<DecisionRow["decide"]> }> = ({
  to,
  decide,
}) => {
  const [dialog, setDialog] = useState<"accept" | "reject" | null>(null);
  const navigate = useNavigate();
  const close = () => setDialog(null);
  const agent = decide.by === "agent";
  return (
    <div className="flex flex-wrap gap-2" data-testid="hub-decide-here">
      <Button kind="primary" size="sm" onClick={() => setDialog("accept")}>
        {d.accept}
      </Button>
      <Button kind="tertiary" size="sm" onClick={() => setDialog("reject")}>
        {d.reject}
      </Button>
      <Button kind="ghost" size="sm" onClick={() => navigate(to)}>
        {d.contextButton}
      </Button>
      {dialog === "accept" &&
        (agent ? (
          <DraftAcceptDialog id={decide.id} onClose={close} stay />
        ) : (
          <OwnerAcceptDialog id={decide.id} onClose={close} stay />
        ))}
      {dialog === "reject" &&
        (agent ? (
          <DraftRejectDialog id={decide.id} onClose={close} />
        ) : (
          <OwnerRejectDialog id={decide.id} creator={decide.from} onClose={close} />
        ))}
    </div>
  );
};

/** A kind that has no card of its own: it opens where the work is done (its page). */
const OpenCard: React.FC<{ row: DecisionRow; markSeen: (id: string) => void }> = ({
  row,
  markSeen,
}) => (
  <section
    data-testid="hub-decision-row"
    data-kind={row.kind}
    className="flex flex-col gap-3 border border-solid border-border-light bg-white p-4 sm:p-6"
  >
    <h2 data-testid="hub-decision-title" className="m-0 text-lg font-semibold text-typography-900">
      {row.title}
    </h2>
    {row.meta && <p className="m-0 text-sm text-typography-700">{row.meta}</p>}
    {row.context && (
      <p data-testid="hub-decision-context" className="m-0 text-base text-typography-900">
        {row.context}
      </p>
    )}
    {row.why && <p className="m-0 text-sm text-warning-600">{row.why}</p>}
    {row.hint && (
      <p data-testid="hub-decision-hint" className="m-0 text-sm text-typography-700">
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
    <div className="border-0 border-t border-solid border-border-light pt-4">
      {row.decide ? (
        <DecideHere to={row.to} decide={row.decide} />
      ) : (
        <Link
          to={row.to}
          onClick={row.seenId ? () => markSeen(row.seenId!) : undefined}
          className="inline-flex min-h-10 items-center bg-primary-500 px-4 text-sm text-white no-underline hover:bg-primary-600"
        >
          {ACTION[row.kind]}
        </Link>
      )}
    </div>
  </section>
);

/** The card's label: what the item is, in words (never colour alone). */
const Tag: React.FC<{ row: DecisionRow }> = ({ row }) => {
  const t = cardTag(row);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="hub-decision-tag">
      <span className={`px-2 py-0.5 text-xs font-semibold ${t.tone}`}>{t.tag}</span>
    </div>
  );
};

/**
 * Decisions, for what existed before decision cards: what waits on me, one card at a time, never a
 * list (owner, 2026-12-19). 12-22 redesign (canvas "Product Hub: Decisions redesign"): the card
 * sits centred with its buttons under it; "Card 2 of 19" and its bar move with Previous and Next
 * (Next only skips: nothing is sent); every card carries a tag. 12-24 (owner): the tag is a label
 * only, there are no filters, so the queue is one line of cards. A draft's questions are one card with the draft beside them. A question, an "outside the bets"
 * decision, a leader choice, an idea or a suggestion is answered right here on its own card; every
 * other kind shows what it is and opens where its work is done.
 */
export const NeedsHead: React.FC<{
  rows: DecisionRow[];
  /** The kinds that are answered in place. */
  inline: InlineCard[];
  markSeen: (id: string) => void;
}> = ({ rows, inline, markSeen }) => {
  // Home's rows open Decisions on the first card with their tag (`?tag=Bug`), until I move. Worked
  // out each time, not once: some kinds of card load after the others.
  const [params] = useSearchParams();
  const [moved, setAt] = useState<number | null>(null);
  const tag = params.get(DECISIONS_TAG_PARAM);
  const at = moved ?? Math.max(0, tag ? rows.findIndex(r => cardTag(r).tag === tag) : 0);
  if (!rows.length) return null;
  // A card answered here leaves the list, so the same place shows the next one.
  const i = Math.min(at, rows.length - 1);
  const head = rows[i];
  const n = rows.length;
  const card = inline.find(x => x.id === head.id);
  const wide = head.kind === "draftQuestion" && !!head.draftId;

  return (
    <div
      data-testid="needs-head"
      className={`mx-auto flex w-full flex-col gap-4 ${wide ? "max-w-[1240px]" : "max-w-[880px]"}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-[200px] flex-1 flex-col gap-2">
          <p className="m-0 text-sm text-typography-700" data-testid="needs-head-position">
            <span className="font-semibold text-typography-900">{c.position(i + 1, n)}</span>{" "}
            {c.waiting}
          </p>
          <div aria-hidden className="h-1 w-full bg-gray-100">
            <div className="h-1 bg-primary-500" style={{ width: `${((i + 1) / n) * 100}%` }} />
          </div>
        </div>
        {n > 1 && (
          <div className="flex gap-2">
            <Button kind="tertiary" size="sm" disabled={i === 0} onClick={() => setAt(i - 1)}>
              {c.previous}
            </Button>
            <Button kind="tertiary" size="sm" onClick={() => setAt(i + 1 < n ? i + 1 : 0)}>
              {c.next}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2" key={head.id}>
        <Tag row={head} />
        {wide ? (
          <DraftWithQuestions draftId={head.draftId!} />
        ) : card ? (
          <CardLabelled.Provider value>{card.node(false)}</CardLabelled.Provider>
        ) : (
          <OpenCard row={head} markSeen={markSeen} />
        )}
      </div>
    </div>
  );
};
