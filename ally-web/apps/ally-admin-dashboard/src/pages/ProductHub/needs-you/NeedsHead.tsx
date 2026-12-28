import React, { useEffect, useState } from "react";

import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDecisionWhy,
  useNotNowHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { CardLabelled } from "../components/DecisionCard";
import { needsHeadCopy as c, decisionOrderCopy, ownerDecisionCopy } from "../copy";
import { ACTION, cardTag, DECISIONS_TAG_PARAM, type DecisionRow } from "./decisionRows";
import { DecidedButton, DecisionsBar } from "./DecisionsBar";
import { WhereFrom } from "./DraftSources";
import { DraftWithQuestions } from "./DraftWithQuestions";
import { DraftAcceptDialog, DraftRejectDialog } from "./GeneratedDraftPage";
import { OwnerAcceptDialog, OwnerRejectDialog } from "./OwnerDecisionPage";

import type { WaitingCard } from "./useWaitingCards";

/** A card that is answered right on the head card. */
export type InlineCard = Pick<WaitingCard, "id" | "node">;

const d = ownerDecisionCopy.decisions;
const o = decisionOrderCopy;

/** 12-28 (owner): what its place rests on, in a line or two; the sources beside it have the rest. */
const WhyHere: React.FC<{ why: HubDecisionWhy }> = ({ why }) => {
  const w = o.why;
  const raised = why.people
    ? `${w.people(why.people)}${
        why.sources ? `, and ${w.also(why.sources)}.` : why.people === 1 ? `, and ${w.alone}.` : "."
      }`
    : why.sources
      ? w.found(why.sources)
      : null;
  const lines = [
    raised,
    why.newNotes ? w.newNotes(why.newNotes) : null,
    why.lane ? w.lane(why.lane) : null,
    why.like ? w.like(why.like.title, why.like.accepted) : null,
  ].filter((x): x is string => !!x);
  if (!lines.length) return null;
  return (
    <div data-testid="hub-decision-why" className="flex max-w-[760px] flex-col gap-1 text-sm">
      <h3 className="m-0 text-sm font-semibold text-typography-900">{w.title}</h3>
      {lines.map(l => (
        <p key={l} className="m-0 text-typography-700">
          {l}
        </p>
      ))}
    </div>
  );
};

/** 12-24 (owner): an Opportunity is decided on its card; Context opens the full page. */
const DecideHere: React.FC<{
  to: string;
  decide: NonNullable<DecisionRow["decide"]>;
  /** Left out for one already put off. */
  onNotNow?: () => void;
}> = ({ to, decide, onNotNow }) => {
  const [dialog, setDialog] = useState<"accept" | "reject" | null>(null);
  const navigate = useNavigate();
  const close = () => setDialog(null);
  const agent = decide.by === "agent";
  return (
    <div className="flex flex-wrap gap-2" data-testid="hub-decide-here">
      <Button variant="primary" size="sm" onClick={() => setDialog("accept")}>
        {d.accept}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setDialog("reject")}>
        {d.reject}
      </Button>
      {onNotNow && (
        <Button variant="secondary" size="sm" onClick={onNotNow}>
          {o.notNow}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={() => navigate(to)}>
        {d.contextButton}
      </Button>
      {dialog === "accept" &&
        (agent ? (
          <DraftAcceptDialog id={decide.id} onClose={close} stay />
        ) : (
          <OwnerAcceptDialog id={decide.id} raisedBy={decide.fromId} onClose={close} stay />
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
const OpenCard: React.FC<{
  row: DecisionRow;
  markSeen: (id: string) => void;
  onNotNow: () => void;
}> = ({ row, markSeen, onNotNow }) => (
  <section
    data-testid="hub-decision-row"
    data-kind={row.kind}
    className="flex flex-col border border-solid border-border-light bg-white lg:flex-row"
  >
    <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-6">
      <Tag row={row} />
      <h2
        data-testid="hub-decision-title"
        className="m-0 text-xl font-semibold text-typography-900"
      >
        {row.title}
      </h2>
      {row.meta && <p className="m-0 text-sm text-typography-700">{row.meta}</p>}
      {row.context && (
        <p
          data-testid="hub-decision-context"
          className="m-0 max-w-[760px] text-base text-typography-900"
        >
          {row.context}
        </p>
      )}
      {row.place && <WhyHere why={row.place} />}
      {row.notNow && <p className="m-0 text-sm text-typography-700">{o.putOff}</p>}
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
      <div className="mt-auto border-0 border-t border-solid border-border-light pt-4">
        {row.decide ? (
          <DecideHere
            to={row.to}
            decide={row.decide}
            onNotNow={row.notNow ? undefined : onNotNow}
          />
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
    </div>
    {row.sourcesOf && <WhereFrom draftId={row.sourcesOf} />}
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
 * sits centred with its buttons in it; "Card 2 of 19" and its bar move with Previous and Next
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
}> = ({ rows: given, inline, markSeen }) => {
  // Home's rows open Decisions on the first card with their tag (`?tag=Bug`), until I move. Worked
  // out each time, not once: some kinds of card load after the others.
  const [params] = useSearchParams();
  // 12-28: the order changes as decisions are learned from, so the card I am on is kept by what it
  // is. Its number only says where to go on from once it is gone.
  const [on, setOn] = useState<{ id: string | null; at: number } | null>(null);
  const [notNow] = useNotNowHubOwnerDecisionMutation();
  // Put off a moment ago: at the back at once, before the list is read again.
  const [off, setOff] = useState<string | null>(null);
  const wasPutOff = (r: DecisionRow) => r.decide?.id === off && !r.notNow;
  const rows = [
    ...given.filter(r => !wasPutOff(r)),
    ...given.filter(wasPutOff).map(r => ({ ...r, notNow: true })),
  ];
  const tag = params.get(DECISIONS_TAG_PARAM);
  const tagged = tag ? rows.findIndex(r => cardTag(r).tag === tag) : 0;
  const kept = on?.id ? rows.findIndex(r => r.id === on.id) : -1;
  const at = kept >= 0 ? kept : (on?.at ?? Math.max(0, tagged));
  const shown = rows[Math.min(at, rows.length - 1)]?.id ?? null;
  const settled = !!on || tagged >= 0;
  useEffect(() => {
    if (shown && settled)
      setOn(now => (now?.id === shown && now.at === at ? now : { id: shown, at }));
  }, [shown, settled, at]);
  if (!rows.length)
    return (
      <div className="flex justify-end">
        <DecidedButton />
      </div>
    );
  // A card answered here leaves the list, so the same place shows the next one.
  const i = Math.min(at, rows.length - 1);
  const head = rows[i];
  const n = rows.length;
  const card = inline.find(x => x.id === head.id);
  const setAt = (next: number) => setOn({ id: rows[next]?.id ?? null, at: next });
  const putOff = async (id: string) => {
    try {
      await notNow({ id, on: true }).unwrap();
      // It is still in the list, at the back: go on from this place, not after it.
      setOff(id);
      setOn({ id: null, at: i < n - 1 ? i : 0 });
      toast.success(o.putOffDone, {
        action: {
          label: o.undo,
          onClick: () => {
            setOff(null);
            void notNow({ id, on: false });
          },
        },
      });
    } catch (e) {
      toast.error(hubErrorMessage(e, ownerDecisionCopy.chat.failed));
    }
  };
  const wide = head.kind === "draftQuestion" && !!head.draftId;

  return (
    <div data-testid="needs-head" className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
      <DecisionsBar
        position={i + 1}
        total={n}
        sorted={head.decide && !head.notNow ? o.strongest : undefined}
        onPrevious={n > 1 ? () => setAt(i - 1) : undefined}
        onNext={n > 1 ? () => setAt(i + 1 < n ? i + 1 : 0) : undefined}
      />
      <div className="flex flex-col gap-2" key={head.id}>
        {wide ? (
          <DraftWithQuestions draftId={head.draftId!} tag={<Tag row={head} />} />
        ) : card ? (
          <CardLabelled.Provider value={<Tag row={head} />}>
            {card.node(false)}
          </CardLabelled.Provider>
        ) : (
          <OpenCard
            row={head}
            markSeen={markSeen}
            onNotNow={() => head.decide && void putOff(head.decide.id)}
          />
        )}
      </div>
    </div>
  );
};
