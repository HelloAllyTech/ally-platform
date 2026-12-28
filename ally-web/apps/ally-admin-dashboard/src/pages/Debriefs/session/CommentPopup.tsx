import React, { useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { Button, Input } from "@ally-ui-mono/design-system";
import { useAddDebriefCommentMutation } from "@api";
import { en } from "@constants";
import { ExpertCommentDraftAnchor, ExpertCommentTag } from "@types";
import { getErrorMessage } from "@utils";

import { COMMENT_TAGS } from "./commentParts";

/**
 * Select to comment (build notes item 19): a small card under the selected words, in the flow of
 * the page rather than over it, with the quoted words, failure-type chips and a comment box.
 * Shown only to people with review rights; the page never opens it for anyone else.
 */
export const CommentPopup: React.FC<{
  runId: string;
  anchor: ExpertCommentDraftAnchor;
  onDone: () => void;
}> = ({ runId, anchor, onDone }) => {
  const s = en.debriefs.session.comment;
  const [tag, setTag] = useState<ExpertCommentTag | null>(null);
  const [body, setBody] = useState("");
  const [add, { isLoading }] = useAddDebriefCommentMutation();
  const ref = useRef<HTMLDivElement>(null);
  // A click anywhere outside closes it, unless a comment is half-written (losing it would be worse).
  const draft = useRef(false);
  draft.current = body.trim().length > 0;
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !draft.current) onDone();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onDone]);
  const post = async () => {
    try {
      await add({ runId, comment: { ...anchor, body: body.trim(), tag } }).unwrap();
      toast.success(en.debriefs.expertReview.composer.saved);
      onDone();
    } catch (e) {
      toast.error(getErrorMessage(e, en.debriefs.expertReview.composer.failed));
    }
  };
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={s.label}
      data-testid="comment-popup"
      className="flex w-full max-w-[420px] flex-col gap-2.5 self-start rounded-xl border border-neutral-100 bg-white px-3.5 py-3 shadow-ds-float"
      onKeyDown={e => {
        if (e.key === "Escape") onDone();
      }}
    >
      {anchor.quotedText && (
        <div className="border-l-2 border-neutral-200 pl-2.5 text-ds-caption text-neutral-600">
          “{anchor.quotedText}”
          {anchor.turnIndex !== undefined ? ` · ${en.debriefs.session.turn(anchor.turnIndex)}` : ""}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {COMMENT_TAGS.map(t => {
          const on = tag === t;
          return (
            <Button
              key={t}
              variant={on ? "primary" : "secondary"}
              size="sm"
              aria-pressed={on}
              onClick={() => setTag(on ? null : t)}
            >
              {en.debriefs.expertReview.tags[t]}
            </Button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Input
            aria-label={s.input}
            placeholder={s.placeholder}
            value={body}
            autoFocus
            onChange={e => setBody(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && body.trim()) void post();
            }}
          />
        </div>
        <Button
          iconOnly
          aria-label={s.post}
          disabled={!body.trim() || isLoading}
          onClick={() => void post()}
          icon={
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" />
            </svg>
          }
        />
      </div>
    </div>
  );
};
