import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubAgentProposal,
  type HubAgentProposalChoice,
  useDecideHubAgentProposalMutation,
  useGetHubAgentProposalsQuery,
} from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { ACTION, type DecisionRow } from "./decisionRows";

import type { InlineCard } from "./NeedsHead";

const c = hubAgentCopy.proposals;
const subject = hubAgentCopy.draft.subject;
const sourceName = (k: string) => (hubAgentCopy.settings.sources[k] ?? k).toLowerCase();
const n = (v: unknown) => Number(v ?? 0);

/** One proposal in words: the change, and the counts behind it. */
export const proposalText = (p: HubAgentProposal): string => {
  const x = p.payload;
  switch (p.kind) {
    case "bar":
      return c.bar(n(x.current), n(x.proposed), n(x.atBarLikedPct), n(x.overallLikedPct));
    case "source_weight":
      return c.weight(
        sourceName(p.subject),
        n(x.current),
        n(x.proposed),
        n(x.likedPct),
        n(x.overallLikedPct),
      );
    case "theme_bucket":
      return c.themeOut(subject(p.subject), n(x.offStrategy));
    default:
      return c.strategy(
        subject(p.subject),
        n(x.accepts),
        Array.isArray(x.sources) ? x.sources.length : 0,
      );
  }
};

/**
 * Piece 10 (12-18): what the Hub agent learned from the product owners' decisions, for one of
 * them to confirm, and "Could this be a strategy?" for an emerging theme that earned it. Nothing
 * changes until a product owner picks. Empty for everyone else. Each one is a card of the one-card
 * view in Decisions (`NeedsHead`): this gives its rows, its cards and what was just done.
 */
export const useProposalCards = (): {
  rows: DecisionRow[];
  cards: InlineCard[];
  notes: string[];
} => {
  const { data } = useGetHubAgentProposalsQuery(undefined, hubWatch(true, 300_000));
  const [done, setDone] = useState<Record<string, string>>({});
  const open = (data ?? []).filter(p => !done[p.id]);
  return {
    rows: open.map(p => ({
      id: `proposal:${p.id}`,
      kind: "proposal",
      title: proposalText(p),
      meta: "",
      at: null,
      to: hubPath.needsYou(),
      action: ACTION.proposal,
    })),
    cards: open.map(p => ({
      id: `proposal:${p.id}`,
      node: () => <Proposal proposal={p} onDone={msg => setDone(d => ({ ...d, [p.id]: msg }))} />,
    })),
    notes: Object.values(done),
  };
};

const Proposal: React.FC<{ proposal: HubAgentProposal; onDone: (message: string) => void }> = ({
  proposal: p,
  onDone,
}) => {
  const [decide, { isLoading }] = useDecideHubAgentProposalMutation();
  const [error, setError] = useState("");
  const pick = async (choice: HubAgentProposalChoice) => {
    setError("");
    try {
      const out = await decide({ id: p.id, choice }).unwrap();
      const key =
        out.status === "made_bet" && out.filed === false ? "made_bet_unfiled" : out.status;
      onDone(c.done[key] ?? c.done.dismissed);
    } catch (e) {
      setError(hubErrorMessage(e, c.failed));
    }
  };
  return (
    <section
      data-testid="hub-proposal"
      className="flex flex-col gap-2 border border-solid border-border-light bg-white px-4 py-3"
    >
      {p.kind === "strategy" && (
        <span className="text-sm font-semibold text-typography-900">{c.strategyTitle}</span>
      )}
      <p className="m-0 text-sm text-typography-900">{proposalText(p)}</p>
      <div className="flex flex-wrap gap-2">
        {p.choices.map((ch, i) => (
          <Button
            variant={i === 0 ? "primary" : "secondary"}
            size="sm"
            key={ch}
            disabled={isLoading}
            onClick={() => void pick(ch)}
          >
            {c.choices[ch] ?? ch}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive-600">
          {error}
        </p>
      )}
    </section>
  );
};
