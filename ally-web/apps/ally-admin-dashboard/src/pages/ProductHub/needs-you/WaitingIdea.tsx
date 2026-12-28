import React from "react";

import type { HubGeneratedDraft } from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { sourceView } from "./DraftSources";

const c = hubAgentCopy.waiting;

/** 12-25: an idea the agent holds until a person answers its question, before it is written up. */
export const isWaiting = (draft: HubGeneratedDraft) => draft.state === "waiting";

/** Held for an answer, or back in line since it came: either way, not proposed yet. */
export const isUnproposed = (draft: HubGeneratedDraft) =>
  isWaiting(draft) || draft.state === "candidate";

const nothingWritten = (draft: HubGeneratedDraft) =>
  isUnproposed(draft) && !Object.values(draft.prd).some(Boolean);

/** An answer the agent isn't sure of: it says so itself, or no source is behind it. */
const isUnsure = (draft: HubGeneratedDraft, key: string): boolean => {
  if (!isWaiting(draft) || !draft.prd[key]) return false;
  const refs = new Set(draft.signals.map(s => s.ref));
  return (
    !!draft.waiting?.unsure.includes(key) ||
    !draft.claims.some(x => x.section === key && x.signalRefs.some(r => refs.has(r)))
  );
};

const MARK = "self-start bg-warning-50 px-2 py-0.5 text-xs text-warning-700";

export const UnfinishedMark: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) =>
  isWaiting(draft) ? (
    <span className={MARK} data-testid="hub-draft-unfinished">
      {c.unfinished}
    </span>
  ) : null;

export const UnsureMark: React.FC<{ draft: HubGeneratedDraft; section: string }> = ({
  draft,
  section,
}) =>
  isUnsure(draft, section) ? (
    <span className={`shrink-0 ${MARK}`} data-testid="hub-draft-unsure">
      {c.unsure}
    </span>
  ) : null;

/** The draft's parts; while none is written, what the agent understood and the notes behind it. */
export const WrittenOrUnderstood: React.FC<{
  draft: HubGeneratedDraft;
  children: React.ReactNode;
}> = ({ draft, children }) => {
  if (!nothingWritten(draft)) return <>{children}</>;
  const notes = draft.signals.filter(s => s.note?.body);
  return (
    <section className="flex flex-col gap-3 py-2 text-sm" data-testid="hub-draft-understood">
      <p className="m-0 text-typography-700">
        {isWaiting(draft) ? c.nothingWritten : c.writtenNext}
      </p>
      {draft.waiting?.understood && (
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-sm font-semibold">{c.understood}</h3>
          <p className="m-0 whitespace-pre-wrap text-typography-900">{draft.waiting.understood}</p>
        </div>
      )}
      {notes.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-sm font-semibold">{c.notes(notes.length)}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {notes.map(s => {
              const { by, words } = sourceView(s);
              return (
                <li key={s.ref} className="flex flex-col gap-0.5">
                  <span className="text-typography-900">{words}</span>
                  {by && <span className="text-xs text-typography-700">{by}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};

/** What happens once the questions on it are answered. */
export const WhenAnswered: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => (
  <p className="m-0 text-xs text-typography-700" data-testid="hub-draft-when-answered">
    {isWaiting(draft)
      ? c.whenAnswered
      : draft.state === "with_owner"
        ? c.whenAnsweredWithOwner
        : c.whenAnsweredAsking}
  </p>
);
