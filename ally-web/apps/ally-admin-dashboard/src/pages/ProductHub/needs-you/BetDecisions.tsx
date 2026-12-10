import React from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useDecideHubBetMutation } from "@api/productHubBetDecisions";
import type { HubHeldBetDecision } from "@api/productHubNeedsYou";

import { DecisionCard, type DecisionOption } from "../components/DecisionCard";
import { decisionCardCopy as dc, needsYouCopy } from "../copy";
import { hubPath } from "../hubRoutes";

const c = needsYouCopy.bet;

const ACCEPT = "accept";
const DECLINE = "decline";

export const betOptions: DecisionOption[] = [
  { key: ACCEPT, label: c.accept, description: dc.bet.acceptWhat },
  { key: DECLINE, label: c.decline, description: dc.bet.declineWhat },
];

/** How long a bet decision has waited ("5 h"). */
const waited = (iso: string) => needsYouCopy.ago(iso).replace(/ ago$/, "");

/**
 * One "outside the strategy bets" decision for the product owner, as the shared card (board A,
 * instance 4): Accept and Decline are the options, nothing recommended (it's their call), the box
 * is the reason, one Confirm. The rule is code's (a named bet needs a strategy source); this only
 * says whether the reason is enough without one. `onDecide` lets Needs you hold the send for Undo.
 */
export const BetDecision: React.FC<{
  d: HubHeldBetDecision;
  highlight?: boolean;
  onDecide?: (accept: boolean, send: () => Promise<boolean>) => void;
}> = ({ d, highlight, onDecide }) => {
  const [decide, { isLoading }] = useDecideHubBetMutation();
  const send = (accept: boolean, note: string) => async () => {
    try {
      await decide({
        decisionId: d.id,
        accept,
        note: accept ? undefined : note.trim() || undefined,
      }).unwrap();
      toast.success(accept ? c.accepted : c.declined);
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e as never, c.failed));
      return false;
    }
  };
  const owner = d.ownerName ?? c.theOwner;
  return (
    <DecisionCard
      kind="decision"
      compact
      id={`needs-${d.id}`}
      testId="bet-decision"
      highlight={highlight}
      context={
        <Link
          to={hubPath.idea(d.ideaId)}
          className="text-typography-700 no-underline hover:underline"
        >
          {dc.bet.context(owner)}
        </Link>
      }
      age={waited(d.createdAt)}
      question={c.question(d.ideaTitle)}
      quote={
        <>
          {c.why(owner)} <q>{d.reason}</q>
        </>
      }
      hint={dc.bet.hint}
      options={betOptions}
      box={dc.bet.box}
      busy={isLoading}
      primary={{
        label: dc.confirm,
        ready: x => x.picked.length > 0,
        onConfirm: x => {
          const accept = x.picked[0] === ACCEPT;
          const run = send(accept, x.own);
          if (onDecide) onDecide(accept, run);
          else void run();
        },
      }}
    />
  );
};

export const BetDecisions: React.FC<{ decisions: HubHeldBetDecision[] }> = ({ decisions }) => (
  <>
    {decisions.map(d => (
      <BetDecision key={d.id} d={d} />
    ))}
  </>
);
