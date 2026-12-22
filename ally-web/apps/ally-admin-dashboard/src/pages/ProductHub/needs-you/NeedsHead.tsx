import React, { useState } from "react";

import { Link, useSearchParams } from "react-router-dom";

import { needsHeadCopy as c } from "../copy";
import { Button } from "../HubButton";
import { ACTION, cardTag, DECISIONS_TAG_PARAM, type DecisionRow } from "./decisionRows";
import { DraftWithQuestions } from "./DraftWithQuestions";

import type { WaitingCard } from "./useWaitingCards";

/** A card that is answered right on the head card. */
export type InlineCard = Pick<WaitingCard, "id" | "node">;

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
      <Link
        to={row.to}
        onClick={row.seenId ? () => markSeen(row.seenId!) : undefined}
        className="inline-flex min-h-10 items-center bg-primary-500 px-4 text-sm text-white no-underline hover:bg-primary-600"
      >
        {ACTION[row.kind]}
      </Link>
    </div>
  </section>
);

/** The card's tag: a word (never colour alone) and, for a shared tag, which one it is. */
const Tag: React.FC<{ row: DecisionRow }> = ({ row }) => {
  const t = cardTag(row.kind);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="hub-decision-tag">
      <span className={`px-2 py-0.5 text-xs font-semibold ${t.tone}`}>{t.tag}</span>
      {t.sub && <span className="text-xs text-typography-700">{t.sub}</span>}
    </div>
  );
};

/**
 * Decisions, for what existed before decision cards: what waits on me, one card at a time, never a
 * list (owner, 2026-12-19). 12-22 redesign (canvas "Product Hub: Decisions redesign"): the card
 * sits centred with its buttons under it; "Card 2 of 19" and its bar move with Previous and Next
 * (Next only skips: nothing is sent); every card carries a tag, and the tags filter the queue. A
 * draft's questions are one card with the draft beside them. A question, an "outside the bets"
 * decision, a leader choice, an idea or a suggestion is answered right here on its own card; every
 * other kind shows what it is and opens where its work is done.
 */
export const NeedsHead: React.FC<{
  rows: DecisionRow[];
  /** The kinds that are answered in place. */
  inline: InlineCard[];
  markSeen: (id: string) => void;
}> = ({ rows, inline, markSeen }) => {
  // Home's rows open Decisions on their tag (`?tag=Idea`).
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<string | null>(() => params.get(DECISIONS_TAG_PARAM));
  const [at, setAt] = useState(0);
  const tags = [...new Set(rows.map(r => cardTag(r.kind).tag))];
  const active = filter && tags.includes(filter) ? filter : null;
  const shown = active ? rows.filter(r => cardTag(r.kind).tag === active) : rows;
  if (!shown.length) return null;
  // A card answered here leaves the list, so the same place shows the next one.
  const i = Math.min(at, shown.length - 1);
  const head = shown[i];
  const n = shown.length;
  const card = inline.find(x => x.id === head.id);
  const wide = head.kind === "draftQuestion" && !!head.draftId;
  const pick = (tag: string | null) => {
    setFilter(tag);
    setAt(0);
  };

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
      {tags.length > 1 && (
        <div
          role="group"
          aria-label={c.filterLabel}
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          data-testid="needs-head-filters"
        >
          <Button
            kind={active === null ? "primary" : "ghost"}
            size="sm"
            aria-pressed={active === null}
            onClick={() => pick(null)}
          >
            {c.all(rows.length)}
          </Button>
          {tags.map(t => (
            <Button
              key={t}
              kind={active === t ? "primary" : "ghost"}
              size="sm"
              aria-pressed={active === t}
              onClick={() => pick(t)}
            >
              {c.filtered(t, rows.filter(r => cardTag(r.kind).tag === t).length)}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2" key={head.id}>
        <Tag row={head} />
        {wide ? (
          <DraftWithQuestions draftId={head.draftId!} />
        ) : card ? (
          card.node(false)
        ) : (
          <OpenCard row={head} markSeen={markSeen} />
        )}
      </div>
    </div>
  );
};
