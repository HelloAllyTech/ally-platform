import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useDecideHubBetMutation } from "@api/productHubBetDecisions";
import type { HubHeldBetDecision } from "@api/productHubNeedsYou";

import { needsYouCopy } from "../copy";
import { hubPath } from "../hubRoutes";

const c = needsYouCopy.bet;

/**
 * One "outside the strategy bets" decision for the product owner: the idea owner's reason, and a
 * direct yes/no. The rule is code's (a named bet needs a strategy source); this only says whether
 * the reason is enough without one.
 */
const BetDecision: React.FC<{ d: HubHeldBetDecision }> = ({ d }) => {
  const [decide, { isLoading }] = useDecideHubBetMutation();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const send = async (accept: boolean) => {
    try {
      await decide({
        decisionId: d.id,
        accept,
        note: accept ? undefined : note.trim() || undefined,
      }).unwrap();
      toast.success(accept ? c.accepted : c.declined);
    } catch (e) {
      toast.error(hubErrorMessage(e as never, c.failed));
    }
  };
  return (
    <div
      data-testid="bet-decision"
      className="flex flex-col gap-3 border-0 border-t border-solid border-border-light p-4 first:border-t-0"
    >
      <Link
        to={hubPath.idea(d.ideaId)}
        className="text-[16px] font-medium leading-6 text-typography-900 no-underline hover:underline"
      >
        {c.question(d.ideaTitle)}
      </Link>
      <p className="m-0 text-[14px] text-typography-700">
        {c.why(d.ownerName ?? c.theOwner)} <q>{d.reason}</q>
      </p>
      {declining && (
        <textarea
          aria-label={c.noteLabel}
          placeholder={c.notePlaceholder}
          maxLength={500}
          value={note}
          onChange={e => setNote(e.target.value)}
          className="min-h-16 border border-solid border-border-light p-2 text-[14px]"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void send(true)}
          className="cursor-pointer border-0 bg-primary-500 px-4 py-2 text-[14px] text-white disabled:opacity-50"
        >
          {c.accept}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={() => (declining ? void send(false) : setDeclining(true))}
          className="cursor-pointer border border-solid border-primary-500 bg-white px-4 py-2 text-[14px] text-primary-500 disabled:opacity-50"
        >
          {declining ? c.sendDecline : c.decline}
        </button>
      </div>
    </div>
  );
};

export const BetDecisions: React.FC<{ decisions: HubHeldBetDecision[] }> = ({ decisions }) => (
  <>
    {decisions.map(d => (
      <BetDecision key={d.id} d={d} />
    ))}
  </>
);
