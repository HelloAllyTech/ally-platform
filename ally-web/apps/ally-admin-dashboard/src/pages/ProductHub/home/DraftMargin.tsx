import React, { useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubDraftNote,
  productHubDraftNotesApi,
  useAddHubDraftNoteMutation,
  useGetHubDraftNotesQuery,
  useReplyHubDraftNoteMutation,
  useResolveHubDraftNoteMutation,
} from "@api/productHubDraftNotes";

import { draftCopy } from "../copy";

const c = draftCopy.margin;

/** What was selected in the draft, and what the person chose to do with it. */
export interface DraftSelection {
  kind: "hub" | "comment";
  quote: string;
  pieceId: string | null;
}

/** While the Hub is answering, re-read the notes this often. */
export const NOTES_POLL_MS = 4000;

/** The draft's notes, re-read while the Hub is still answering one. */
export const useDraftNotes = (ideaId: string) => {
  // The cached read decides the polling, so the query polls only while the Hub answers.
  const cached = productHubDraftNotesApi.endpoints.getHubDraftNotes.useQueryState(ideaId);
  const working = !!cached.data?.notes.some(n => n.hub?.status === "working");
  const read = useGetHubDraftNotesQuery(ideaId, { pollingInterval: working ? NOTES_POLL_MS : 0 });
  return { notes: read.data?.notes ?? [], owner: read.data?.owner ?? null };
};

const card = "flex flex-col gap-1.5 border border-solid bg-white px-3.5 py-3";
const link =
  "cursor-pointer border-0 bg-transparent p-0 text-xs text-primary-500 underline hover:text-primary-600";

/**
 * The draft's margin (canvas "Draft"): what the Hub researched, a box for the selected text (ask the
 * Hub, or comment for people), then each open thread in the draft's order. Resolved threads fold
 * under one line.
 */
export const DraftMargin: React.FC<{
  ideaId: string;
  notes: HubDraftNote[];
  order: string[];
  selection: DraftSelection | null;
  onDone: () => void;
  research?: React.ReactNode;
}> = ({ ideaId, notes, order, selection, onDone, research }) => {
  const [showResolved, setShowResolved] = useState(false);
  const rank = (n: HubDraftNote) => {
    const i = n.pieceId ? order.indexOf(n.pieceId) : -1;
    return i < 0 ? order.length : i;
  };
  const open = notes.filter(n => !n.resolvedAt).sort((a, b) => rank(a) - rank(b));
  const resolved = notes.filter(n => n.resolvedAt);
  return (
    <aside
      aria-label={c.label}
      data-testid="draft-margin"
      className="hidden w-[320px] shrink-0 flex-col gap-2.5 self-start lg:flex"
    >
      {research}
      {selection && (
        <NoteComposer
          key={`${selection.kind}:${selection.quote}`}
          ideaId={ideaId}
          selection={selection}
          onDone={onDone}
        />
      )}
      {open.map(n => (
        <Thread key={n.id} ideaId={ideaId} note={n} />
      ))}
      {resolved.length > 0 && (
        <button
          type="button"
          className={`${link} self-start`}
          onClick={() => setShowResolved(v => !v)}
        >
          {showResolved ? c.hideResolved : c.resolved(resolved.length)}
        </button>
      )}
      {showResolved && resolved.map(n => <Thread key={n.id} ideaId={ideaId} note={n} />)}
      <span className="px-0.5 py-1 text-xs text-typography-700">{c.hint}</span>
    </aside>
  );
};

const Quote: React.FC<{ text: string | null; kind: "hub" | "comment" }> = ({ text, kind }) =>
  text ? (
    <span
      className={`border-0 border-l-2 border-solid pl-2 text-xs text-typography-700 ${
        kind === "hub" ? "border-primary-200" : "border-warning-300"
      }`}
    >
      “{text}”
    </span>
  ) : null;

const NoteComposer: React.FC<{
  ideaId: string;
  selection: DraftSelection;
  onDone: () => void;
}> = ({ ideaId, selection, onDone }) => {
  const [body, setBody] = useState("");
  const [add, adding] = useAddHubDraftNoteMutation();
  const hub = selection.kind === "hub";
  const send = () => {
    const words = body.trim();
    if (!words) return;
    void add({
      ideaId,
      kind: selection.kind,
      body: words,
      quote: selection.quote,
      ...(selection.pieceId ? { pieceId: selection.pieceId } : {}),
    })
      .unwrap()
      .then(onDone)
      .catch(e => toast.error(hubErrorMessage(e, c.failed)));
  };
  return (
    <div data-testid="draft-note-composer" className={`${card} gap-2 border-2 border-primary-500`}>
      <Quote text={selection.quote} kind={selection.kind} />
      <textarea
        aria-label={hub ? c.askLabel : c.commentLabel}
        rows={2}
        autoFocus
        value={body}
        onChange={e => setBody(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
          if (e.key === "Escape") onDone();
        }}
        className="resize-none border-0 border-b border-solid border-gray-500 bg-background-secondary p-2 text-sm text-typography-900 outline-none focus:border-primary-500"
      />
      <div className="flex items-center gap-3">
        <span className="flex-1 text-xs text-typography-700">{hub ? c.toHub : c.forPeople}</span>
        <button type="button" className={link} onClick={onDone}>
          {c.cancel}
        </button>
        <button
          type="button"
          disabled={!body.trim() || adding.isLoading}
          onClick={send}
          className="h-8 cursor-pointer border-0 bg-primary-500 px-3 text-xs text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-typography-700"
        >
          {hub ? c.ask : c.comment}
        </button>
      </div>
    </div>
  );
};

const Who: React.FC<{ name: string | null; mine?: boolean }> = ({ name, mine }) => (
  <b className="font-semibold">{mine ? c.you : (name ?? c.someone)}</b>
);

const Thread: React.FC<{ ideaId: string; note: HubDraftNote }> = ({ ideaId, note: n }) => {
  const [replying, setReplying] = useState(false);
  const [body, setBody] = useState("");
  const [reply, sending] = useReplyHubDraftNoteMutation();
  const [resolve] = useResolveHubDraftNoteMutation();
  const hub = n.kind === "hub";
  const send = () => {
    const words = body.trim();
    if (!words) return;
    void reply({ ideaId, noteId: n.id, body: words })
      .unwrap()
      .then(() => {
        setBody("");
        setReplying(false);
      })
      .catch(e => toast.error(hubErrorMessage(e, c.failed)));
  };
  return (
    <div
      data-testid="draft-note"
      data-kind={n.kind}
      className={`${card} border-border-light ${n.resolvedAt ? "opacity-70" : ""}`}
    >
      <Quote text={n.quote} kind={n.kind} />
      <span className="text-sm leading-snug text-typography-900">
        <Who name={n.by.name} mine={n.mine} /> · {n.body}
      </span>
      {hub && <HubAnswer note={n} />}
      {n.replies.map(r => (
        <span
          key={r.id}
          className="border-0 border-l border-solid border-border-light pl-2 text-sm text-typography-900"
        >
          <Who name={r.by.name} mine={r.mine} /> · {r.body}
        </span>
      ))}
      {!hub && <span className="text-xs text-typography-700">{c.forPeople}</span>}
      {replying ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            aria-label={c.replyLabel}
            rows={2}
            autoFocus
            value={body}
            onChange={e => setBody(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
              if (e.key === "Escape") setReplying(false);
            }}
            className="resize-none border-0 border-b border-solid border-gray-500 bg-background-secondary p-2 text-sm outline-none focus:border-primary-500"
          />
          <div className="flex justify-end gap-3">
            <button type="button" className={link} onClick={() => setReplying(false)}>
              {c.cancel}
            </button>
            <button
              type="button"
              disabled={!body.trim() || sending.isLoading}
              onClick={send}
              className="h-8 cursor-pointer border-0 bg-primary-500 px-3 text-xs text-white disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-typography-700"
            >
              {c.reply}
            </button>
          </div>
        </div>
      ) : (
        !n.resolvedAt && (
          <div className="flex gap-3">
            <button type="button" className={link} onClick={() => setReplying(true)}>
              {c.reply}
            </button>
            {n.canResolve && (
              <button
                type="button"
                className={link}
                onClick={() =>
                  void resolve({ ideaId, noteId: n.id })
                    .unwrap()
                    .catch(e => toast.error(hubErrorMessage(e, c.failed)))
                }
              >
                {c.resolve}
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
};

const HubAnswer: React.FC<{ note: HubDraftNote }> = ({ note }) => {
  const status = note.hub?.status;
  if (status === "working")
    return <span className="text-xs text-typography-700">{c.hubWorking}</span>;
  if (status !== "answered" || !note.hub?.answer)
    return <span className="text-xs text-warning-700">{c.hubFailed}</span>;
  return (
    <div className="flex flex-col gap-1 bg-background-secondary px-2.5 py-2">
      <span className="text-xs font-semibold text-success-700">{c.hub}</span>
      <span className="whitespace-pre-wrap text-sm leading-snug text-typography-900">
        {note.hub.answer}
      </span>
      {note.hub.citations.length > 0 && (
        <span className="text-xs text-typography-700">
          {note.hub.citations
            .map(x => x.label ?? x.id)
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
    </div>
  );
};
