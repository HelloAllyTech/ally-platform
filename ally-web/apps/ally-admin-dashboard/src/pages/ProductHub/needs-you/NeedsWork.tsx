import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useReplyHubDraftNoteMutation } from "@api/productHubDraftNotes";
import type { HubEditToReview, HubNeedsYou, HubReplyWaiting } from "@api/productHubNeedsYou";
import { type HubPrdSectionKey, useReviewHubPrdSectionMutation } from "@api/productHubRoadmap";

import { shortDate, workCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";

/** Which list Needs you shows: `?show=edits` or `?show=replies` (revamp R7). */
export const NEEDS_SHOW_PARAM = "show";
export type NeedsShow = "edits" | "replies";

/** Updates that are @mentions, still unread: they sit with the replies. */
export const unreadMentions = (data: HubNeedsYou) =>
  data.updates.filter(u => u.kind === "mentioned" && u.unread);

const row =
  "flex flex-col gap-1.5 border-0 border-b border-solid border-border-light bg-white px-4 py-3.5 last:border-b-0";
const primary =
  "h-8 cursor-pointer border-0 bg-primary-500 px-3 text-xs text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-typography-700";
const ghost =
  "flex h-8 cursor-pointer items-center border border-solid border-border-light bg-white px-3 text-xs text-typography-900 no-underline hover:bg-background-secondary disabled:cursor-not-allowed";

/**
 * Needs you's Edits to review and Replies & mentions (revamp R7, canvas "Revamp · act first"):
 * each a list, oldest first, acted on in place. An edit is the Hub's newer text for a PRD section
 * someone edited: accept it, keep the edit, or open the PRD. A reply is the latest word in a draft
 * margin thread you're part of: reply here or open the draft; replying clears it.
 */
export const NeedsWork: React.FC<{ data: HubNeedsYou; show: NeedsShow }> = ({ data, show }) => {
  const edits = data.edits ?? [];
  const replies = data.replies ?? [];
  const mentions = unreadMentions(data);
  const n = show === "edits" ? edits.length : replies.length + mentions.length;
  return (
    <div
      data-testid={`needs-${show}`}
      className="flex flex-col gap-3 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      {n === 0 ? (
        <p
          data-testid="needs-work-empty"
          className="m-0 border border-solid border-border-light bg-white px-4 py-3 text-sm text-typography-700"
        >
          {show === "edits" ? c.noEdits : c.noReplies}
        </p>
      ) : (
        <div className="flex flex-col border border-solid border-border-light">
          {show === "edits"
            ? edits.map(e => <EditRow key={`${e.code}:${e.section}`} edit={e} />)
            : [
                ...replies.map(r => <ReplyRow key={r.noteId} reply={r} />),
                ...mentions.map(m => (
                  <div key={m.id} data-testid="needs-mention" className={row}>
                    <span className="text-sm text-typography-900">{m.text}</span>
                    <span className="text-xs text-typography-700">
                      {[c.mention, shortDate(m.createdAt)].filter(Boolean).join(" · ")}
                    </span>
                    {m.opportunityCode && (
                      <div className="flex gap-2">
                        <Link to={hubPath.opportunity(m.opportunityCode)} className={ghost}>
                          {c.open}
                        </Link>
                      </div>
                    )}
                  </div>
                )),
              ]}
        </div>
      )}
    </div>
  );
};

const EditRow: React.FC<{ edit: HubEditToReview }> = ({ edit: e }) => {
  const [review, reviewing] = useReviewHubPrdSectionMutation();
  const choose = (choice: "hub" | "mine") =>
    void review({
      code: e.code,
      key: e.section as HubPrdSectionKey,
      choice,
      baseVersion: e.baseVersion,
    })
      .unwrap()
      .then(() => toast.success(choice === "hub" ? c.accepted : c.kept))
      .catch(err => toast.error(hubErrorMessage(err, c.failed)));
  return (
    <div data-testid="needs-edit" className={row}>
      <span className="text-sm font-semibold text-typography-900">{c.editTitle(e.heading)}</span>
      <span className="text-xs text-typography-700">
        {[e.code, e.title, c.editWhy(e.editedBy), shortDate(e.proposedAt)]
          .filter(Boolean)
          .join(" · ")}
      </span>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primary}
          disabled={reviewing.isLoading}
          onClick={() => choose("hub")}
        >
          {c.accept}
        </button>
        <button
          type="button"
          className={ghost}
          disabled={reviewing.isLoading}
          onClick={() => choose("mine")}
        >
          {c.keep}
        </button>
        <Link to={hubPath.opportunity(e.code)} className={ghost}>
          {c.reviewInPrd}
        </Link>
      </div>
    </div>
  );
};

const ReplyRow: React.FC<{ reply: HubReplyWaiting }> = ({ reply: r }) => {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [send, sending] = useReplyHubDraftNoteMutation();
  const go = () => {
    const words = body.trim();
    if (!words) return;
    void send({ ideaId: r.ideaId, noteId: r.noteId, body: words })
      .unwrap()
      .then(() => toast.success(c.replied))
      .catch(err => toast.error(hubErrorMessage(err, c.failed)));
  };
  return (
    <div data-testid="needs-reply" className={row}>
      <span className="text-sm text-typography-900">
        <b className="font-semibold">{r.from ?? c.someone}</b>: “{r.text}”
      </span>
      <span className="text-xs text-typography-700">
        {[r.ideaTitle, r.quote ? c.on(r.quote) : null, shortDate(r.at)].filter(Boolean).join(" · ")}
      </span>
      {open ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            aria-label={c.replyLabel}
            rows={2}
            autoFocus
            value={body}
            onChange={e => setBody(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) go();
              if (e.key === "Escape") setOpen(false);
            }}
            className="resize-none border-0 border-b border-solid border-gray-500 bg-background-secondary p-2 text-sm outline-none focus:border-primary-500"
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={primary}
              disabled={!body.trim() || sending.isLoading}
              onClick={go}
            >
              {c.reply}
            </button>
            <button type="button" className={ghost} onClick={() => setOpen(false)}>
              {c.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" className={primary} onClick={() => setOpen(true)}>
            {c.reply}
          </button>
          <Link to={hubPath.idea(r.ideaId)} className={ghost}>
            {c.open}
          </Link>
        </div>
      )}
    </div>
  );
};
