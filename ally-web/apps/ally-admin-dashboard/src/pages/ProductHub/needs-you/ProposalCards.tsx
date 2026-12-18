import React, { useState } from "react";

import {
  type HubAgentProposal,
  type HubAgentProposalChoice,
  useDecideHubAgentProposalMutation,
  useGetHubAgentProposalsQuery,
} from "@api/productHubGenerator";
import { hubErrorMessage } from "@api/productHub";

import { hubAgentCopy } from "../copy";
import { hubWatch } from "../hubLive";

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
 * changes until a product owner picks. Empty for everyone else.
 */
export const ProposalCards: React.FC = () => {
  const { data } = useGetHubAgentProposalsQuery(undefined, hubWatch(true, 300_000));
  const [decide, { isLoading }] = useDecideHubAgentProposalMutation();
  const [done, setDone] = useState<Record<string, string>>({});
  const [error, setError] = useState<Record<string, string>>({});
  const list = (data ?? []).filter(p => !done[p.id]);
  if (!list.length && !Object.keys(done).length) return null;
  const pick = async (p: HubAgentProposal, choice: HubAgentProposalChoice) => {
    setError(e => ({ ...e, [p.id]: "" }));
    try {
      const out = await decide({ id: p.id, choice }).unwrap();
      const key =
        out.status === "made_bet" && out.filed === false ? "made_bet_unfiled" : out.status;
      setDone(d => ({ ...d, [p.id]: c.done[key] ?? c.done.dismissed }));
    } catch (e) {
      setError(x => ({ ...x, [p.id]: hubErrorMessage(e, c.failed) }));
    }
  };
  return (
    <section className="flex w-full flex-col gap-3" data-testid="hub-proposals">
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 font-serif text-xl font-normal text-typography-900">{c.title}</h2>
        <p className="m-0 text-sm text-typography-700">{c.sub}</p>
      </div>
      {Object.entries(done).map(([id, msg]) => (
        <p key={id} role="status" className="m-0 text-sm text-success-600">
          {msg}
        </p>
      ))}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {list.map(p => (
          <li
            key={p.id}
            data-testid="hub-proposal"
            className="flex flex-col gap-2 border border-solid border-border-light bg-white px-4 py-3"
          >
            {p.kind === "strategy" && (
              <span className="text-sm font-semibold text-typography-900">{c.strategyTitle}</span>
            )}
            <p className="m-0 text-sm text-typography-900">{proposalText(p)}</p>
            <div className="flex flex-wrap gap-2">
              {p.choices.map((ch, i) => (
                <button
                  key={ch}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void pick(p, ch)}
                  className={`flex min-h-9 cursor-pointer items-center border border-solid px-3.5 text-sm disabled:opacity-50 ${
                    i === 0
                      ? "border-primary-500 bg-primary-500 text-white"
                      : "border-border-light bg-white text-typography-900"
                  }`}
                >
                  {c.choices[ch] ?? ch}
                </button>
              ))}
            </div>
            {error[p.id] && (
              <p role="alert" className="m-0 text-sm text-destructive-600">
                {error[p.id]}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
