import React, { useId, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubDraftPart, useCorrectHubDraftPartMutation } from "@api/productHubOwnerDecisions";

import { ownerDecisionCopy } from "../copy";
import { Button } from "../HubButton";
import { TextArea } from "../HubControls";

const c = ownerDecisionCopy.parts;

const EDGE: Record<HubDraftPart["state"], string> = {
  remark: "border-l-warning-600",
  conflict: "border-l-warning-600",
  open: "border-l-border-medium",
  answer: "border-l-transparent",
};

/** For the product owner to weigh: nobody answers it, and it doesn't stop anything. */
const toWeigh = (part: HubDraftPart) => part.state === "conflict" || part.state === "remark";

const byLine = (part: HubDraftPart, from: string | null) => {
  if (part.state === "remark") return c.remark;
  if (part.state === "conflict") return c.conflict;
  if (part.state === "open") return c.open;
  if (part.by === "agent") return c.byAgent;
  return from ? c.byPerson(from) : c.byYou;
};

const Part: React.FC<{ part: HubDraftPart; ideaId: string | null; from: string | null }> = ({
  part,
  ideaId,
  from,
}) => {
  const id = useId();
  const [words, setWords] = useState<string | null>(null);
  const [correct, saving] = useCorrectHubDraftPartMutation();
  const editable = !!ideaId && part.by === "agent" && !toWeigh(part);
  const save = async () => {
    if (!ideaId || !words?.trim() || saving.isLoading) return;
    try {
      await correct({
        ideaId,
        ideaPieceId: part.pieceId,
        criterionKey: part.key,
        words: words.trim(),
      }).unwrap();
      setWords(null);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.failed));
    }
  };
  return (
    <li
      className={`flex flex-col gap-1 border border-l-4 border-solid border-border-light bg-white px-4 py-3 ${EDGE[part.state]}`}
      data-testid={`draft-part-${part.state}`}
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-semibold text-typography-900">{part.label}</span>
        <span className={`text-xs ${toWeigh(part) ? "text-warning-600" : "text-typography-700"}`}>
          {byLine(part, from)}
        </span>
      </span>
      {words === null ? (
        <>
          <p className="m-0 whitespace-pre-wrap text-sm text-typography-900">{part.text}</p>
          {part.sources.length > 0 && (
            <p className="m-0 text-xs text-typography-700">{c.from(part.sources)}</p>
          )}
          {toWeigh(part) && ideaId && (
            <p className="m-0 text-xs text-typography-700">{c.conflictNote}</p>
          )}
          {editable && (
            <div>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => setWords(part.state === "open" ? "" : part.text)}
                aria-label={part.state === "open" ? c.answerOf(part.label) : c.changeOf(part.label)}
              >
                {part.state === "open" ? c.answer : c.change}
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <TextArea
            id={`${id}-words`}
            labelText={part.label}
            hideLabel
            rows={3}
            autoFocus
            value={words}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWords(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              kind="primary"
              size="sm"
              disabled={!words.trim() || saving.isLoading}
              onClick={() => void save()}
            >
              {saving.isLoading ? c.saving : c.save}
            </Button>
            <Button kind="ghost" size="sm" onClick={() => setWords(null)}>
              {c.cancel}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};

/**
 * 12-22: an Opportunity's parts, each with who wrote it, in ally-be's order: what goes against the
 * strategy, what is open, then the rest. `ideaId` lets its creator put the agent's parts in their
 * own words before sending; without it the list is read-only (`from`: its creator's name).
 */
export const DraftParts: React.FC<{
  parts: HubDraftPart[];
  ideaId?: string;
  from?: string | null;
  /** A heading over the list (none: the page says what it is). */
  label?: string;
}> = ({ parts, ideaId, from, label }) => (
  <section className="flex flex-col gap-2">
    {label && <h3 className="m-0 text-sm font-semibold text-typography-900">{label}</h3>}
    <ul
      className="m-0 flex list-none flex-col gap-2 p-0"
      aria-label={label ?? c.heading}
      data-testid="draft-parts"
    >
      {parts.map(p => (
        <Part key={`${p.pieceId}:${p.key}`} part={p} ideaId={ideaId ?? null} from={from ?? null} />
      ))}
    </ul>
  </section>
);
