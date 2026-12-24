import React, { useState } from "react";

import {
  type HubCandidate,
  type HubCandidateReaction,
  useGetHubCandidatesQuery,
  useReactToHubCandidateMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { Button } from "../HubButton";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { ACTION, type DecisionRow } from "./decisionRows";

import type { InlineCard } from "./NeedsHead";

const c = hubAgentCopy.candidates;
const kinds = hubAgentCopy.draft.sourceKinds;

/**
 * Pieces 8-9 (12-18): the Hub agent's weekly candidate cards, for the product owners. Problem
 * first, then why it matters, its size and the evidence line; one tap reacts. Draft it drafts it, Not
 * this asks why (a fixed reason or a few words). 12-22: no Later on the card; Decisions' Next skips. The card's bucket is
 * never shown. Empty for everyone else (ally-be returns none). Each one is a card of the one-card
 * view in Decisions (`NeedsHead`), never a section: this gives its rows, its cards and what was
 * just done.
 */
export const useCandidateCards = (): {
  rows: DecisionRow[];
  cards: InlineCard[];
  notes: string[];
} => {
  const { data } = useGetHubCandidatesQuery(undefined, hubWatch(true, 60_000));
  const [done, setDone] = useState<Record<string, string>>({});
  const open = (data?.candidates ?? []).filter(x => !done[x.id]);
  return {
    rows: open.map(x => ({
      id: `candidate:${x.id}`,
      kind: "candidate",
      title: x.title,
      meta: x.problem,
      at: null,
      to: hubPath.needsYou(),
      action: ACTION.candidate,
    })),
    cards: open.map(x => ({
      id: `candidate:${x.id}`,
      node: () => (
        <Card
          candidate={x}
          reasons={data?.declineReasons ?? []}
          onDone={msg => setDone(d => ({ ...d, [x.id]: msg }))}
        />
      ),
    })),
    notes: Object.values(done),
  };
};

const words = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/,|\band\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const sameWords = (a: string | null | undefined, b: string | null | undefined) =>
  words(a) === words(b);

const Card: React.FC<{
  candidate: HubCandidate;
  reasons: { key: string; label: string }[];
  onDone: (message: string) => void;
}> = ({ candidate: x, reasons, onDone }) => {
  const [react, { isLoading }] = useReactToHubCandidateMutation();
  const [evidence, setEvidence] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  // The agent often sizes an idea by its evidence: the same words are shown once.
  const size = sameWords(x.size, x.evidence) ? null : x.size;

  const send = async (reaction: HubCandidateReaction) => {
    setError(null);
    try {
      const out = await react({
        id: x.id,
        reaction,
        ...(reaction === "down"
          ? { reason: reason || undefined, note: note.trim() || undefined }
          : {}),
      }).unwrap();
      onDone(
        reaction === "up"
          ? out.drafting
            ? c.drafting
            : out.queueFull
              ? c.queueFull
              : c.queued
          : reaction === "down"
            ? c.declined
            : c.deferred,
      );
    } catch {
      setError(c.failed);
    }
  };

  return (
    <section
      data-testid="hub-candidate"
      className="flex flex-col gap-4 border border-solid border-border-light bg-white p-4 sm:p-6"
    >
      <h2 className="m-0 text-lg font-semibold text-typography-900">{x.title}</h2>
      <p className="m-0 text-base text-typography-900">{x.problem}</p>
      {x.why && (
        <div className="flex flex-col gap-1 border border-solid border-border-light bg-background-secondary px-4 py-3">
          <span className="text-xs font-semibold text-typography-700">{c.why}</span>
          <p className="m-0 text-sm text-typography-700">{x.why}</p>
        </div>
      )}
      {(size || x.evidence) && (
        <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {size && (
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-typography-700">{c.size}</dt>
              <dd className="m-0 text-sm text-typography-900">{size}</dd>
            </div>
          )}
          {x.evidence && (
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-typography-700">{c.evidence}</dt>
              <dd className="m-0 text-sm text-typography-900">{x.evidence}</dd>
            </div>
          )}
        </dl>
      )}
      {x.labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {x.labels.map(l => (
            <span key={l} className="bg-gray-100 px-2 py-0.5 text-xs text-typography-900">
              {l}
            </span>
          ))}
        </div>
      )}
      {x.signals.length > 0 && (
        <div className="flex flex-col gap-2 border-0 border-t border-solid border-border-light pt-3">
          <Button
            kind="ghost"
            size="sm"
            onClick={() => setEvidence(v => !v)}
            className="self-start"
          >
            {evidence ? c.hideEvidence : c.showEvidence}
          </Button>
          {evidence && (
            <ul className="m-0 flex list-none flex-col gap-1.5 border-0 border-l-2 border-solid border-border-light py-0 pl-3">
              {x.signals.map((s, i) => (
                <li key={i} className="text-sm text-typography-700">
                  <span className="font-semibold">{kinds[s.source] ?? s.source}</span>
                  {s.quote ? `: “${s.quote}” ` : " "}
                  {c.from(s.authorName)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {asking ? (
        <div className="flex flex-col gap-2" data-testid="hub-candidate-why">
          <span className="text-sm font-medium text-typography-900">{c.downTitle}</span>
          <select
            aria-label={c.downReason}
            value={reason}
            onChange={e => setReason(e.target.value)}
            className="min-h-9 border border-solid border-border-light bg-white px-2 text-sm text-typography-900"
          >
            <option value="">{c.downPick}</option>
            {reasons.map(r => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <textarea
            aria-label={c.downNote}
            placeholder={c.downNote}
            value={note}
            maxLength={1000}
            onChange={e => setNote(e.target.value)}
            rows={2}
            className="border border-solid border-border-light p-2 text-sm text-typography-900"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              kind="primary"
              size="sm"
              disabled={isLoading || (!reason && !note.trim())}
              onClick={() => void send("down")}
            >
              {c.downGo}
            </Button>
            <Button kind="tertiary" size="sm" onClick={() => setAsking(false)}>
              {c.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 border-0 border-t border-solid border-border-light pt-4">
          <Button kind="primary" size="md" disabled={isLoading} onClick={() => void send("up")}>
            {c.up}
          </Button>
          <Button kind="tertiary" size="md" disabled={isLoading} onClick={() => setAsking(true)}>
            {c.down}
          </Button>
          <span className="text-sm text-typography-700">{c.notSure}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive-600">
          {error}
        </p>
      )}
    </section>
  );
};
