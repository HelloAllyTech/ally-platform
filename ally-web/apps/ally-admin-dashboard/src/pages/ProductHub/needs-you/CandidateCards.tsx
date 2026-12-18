import React, { useState } from "react";

import { Button } from "@ally-ui-mono/ui-shared";
import {
  type HubCandidate,
  type HubCandidateReaction,
  useGetHubCandidatesQuery,
  useReactToHubCandidateMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { hubWatch } from "../hubLive";

const c = hubAgentCopy.candidates;
const kinds = hubAgentCopy.draft.sourceKinds;

/**
 * Pieces 8-9 (12-18): the Hub agent's weekly candidate cards, for the product owners. Problem
 * first, then why it matters, its size and the evidence line; one tap reacts. 👍 drafts it, 👎 asks
 * why (a fixed reason or a few words), Later lets a later run bring it back. The card's bucket is
 * never shown. Empty for everyone else (ally-be returns none).
 */
export const CandidateCards: React.FC = () => {
  const { data } = useGetHubCandidatesQuery(undefined, hubWatch(true, 60_000));
  const [done, setDone] = useState<Record<string, string>>({});
  const list = data?.candidates ?? [];
  if (!list.length && !Object.keys(done).length) return null;
  const open = list.filter(x => !done[x.id]);
  return (
    <section className="flex w-full flex-col gap-3" data-testid="hub-candidates">
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 font-serif text-xl font-normal text-typography-900">
          {c.title(open.length)}
        </h2>
        <p className="m-0 text-sm text-typography-700">{c.sub}</p>
      </div>
      {Object.entries(done).map(([id, msg]) => (
        <p key={id} role="status" className="m-0 text-sm text-success-600">
          {msg}
        </p>
      ))}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {open.map(x => (
          <Card
            key={x.id}
            candidate={x}
            reasons={data?.declineReasons ?? []}
            onDone={msg => setDone(d => ({ ...d, [x.id]: msg }))}
          />
        ))}
      </ul>
    </section>
  );
};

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
    <li
      data-testid="hub-candidate"
      className="flex flex-col gap-2 border border-solid border-border-light bg-white px-4 py-3"
    >
      <span className="text-sm font-semibold text-typography-900">{x.title}</span>
      <p className="m-0 text-sm text-typography-900">{x.problem}</p>
      {x.why && (
        <p className="m-0 text-sm text-typography-700">
          <span className="font-medium">{c.why}: </span>
          {x.why}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-typography-700">
        {x.size && (
          <span>
            <span className="font-medium">{c.size}: </span>
            {x.size}
          </span>
        )}
        {x.evidence && (
          <span>
            <span className="font-medium">{c.evidence}: </span>
            {x.evidence}
          </span>
        )}
      </div>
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
        <Button kind="ghost" size="sm" onClick={() => setEvidence(v => !v)} className="self-start">
          {evidence ? c.hideEvidence : c.showEvidence}
        </Button>
      )}
      {evidence && (
        <ul className="m-0 flex list-none flex-col gap-1.5 border-0 border-l-2 border-solid border-border-light py-0 pl-3">
          {x.signals.map((s, i) => (
            <li key={i} className="text-xs text-typography-700">
              <span className="font-medium">{kinds[s.source] ?? s.source}</span>
              {s.quote ? `: “${s.quote}” ` : " "}
              {c.from(s.authorName)}
            </li>
          ))}
        </ul>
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
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" size="sm" disabled={isLoading} onClick={() => void send("up")}>
            {c.up}
          </Button>
          <Button kind="tertiary" size="sm" disabled={isLoading} onClick={() => setAsking(true)}>
            {c.down}
          </Button>
          <Button kind="tertiary" size="sm" disabled={isLoading} onClick={() => void send("later")}>
            {c.later}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive-600">
          {error}
        </p>
      )}
    </li>
  );
};
