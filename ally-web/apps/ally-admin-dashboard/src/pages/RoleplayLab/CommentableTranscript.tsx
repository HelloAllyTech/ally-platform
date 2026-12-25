import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import {
  useAddRoleplayLabCommentMutation,
  type RoleplayLabComment,
  type RoleplayLabTranscriptLine,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { LAB_PANEL } from "./LabPanels";
import { placeCoachNotes, type CoachNote } from "./labProtocol";
import {
  LINE_TEXT_ATTR,
  marksByLine,
  quoteOf,
  rangeFromSelection,
  segmentsForLine,
  trimRange,
  type TranscriptRange,
} from "./transcriptComments";

/** The mark id of the selection being commented on. */
const DRAFT = "draft";
const QUOTE_PREVIEW_CHARS = 120;
const COMMENT_MAX_CHARS = 2000;

const preview = (quote: string) => {
  const flat = quote.replace(/\s+/g, " ").trim();
  return flat.length > QUOTE_PREVIEW_CHARS ? `${flat.slice(0, QUOTE_PREVIEW_CHARS - 1)}…` : flat;
};

/** Where to float the Comment button: just under the end of the selection, inside `frame`. */
const offerPosition = (range: Range, frame: HTMLElement) => {
  // jsdom has no layout, so these may be missing in tests.
  const rects =
    typeof range.getClientRects === "function" ? Array.from(range.getClientRects()) : [];
  const end =
    rects[rects.length - 1] ??
    (typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null);
  if (!end) return { top: 0, left: 0 };
  const box = frame.getBoundingClientRect();
  return {
    top: end.bottom - box.top + 6,
    left: Math.max(0, Math.min(end.right - box.left - 16, box.width - 120)),
  };
};

interface Props {
  runRef: string;
  lines: RoleplayLabTranscriptLine[];
  comments: RoleplayLabComment[];
  /** What the player's lines are labelled: "You" right after a session, "Player" later. */
  youLabel: string;
  /** The live coach's notes, each shown after the counselor's turn it followed. */
  coachNotes?: CoachNote[];
  className?: string;
  /** Rendered under each line: the run review's rating and labelling controls (LineRating.tsx). */
  lineExtra?: (line: RoleplayLabTranscriptLine) => React.ReactNode;
}

/** A coach note in the conversation: set apart, never part of a selection to comment on. */
export const CoachNoteCard: React.FC<{ note: CoachNote }> = ({ note }) => (
  <div
    role="note"
    aria-label={en.roleplayLab.call.coachNoteLabel}
    className="mt-2 ml-3 select-none rounded-md border-l-2 border-primary-400 bg-primary-50 px-3 py-2"
  >
    <p className="text-xs text-primary-700">{en.roleplayLab.call.coachMark}</p>
    <p className="text-sm text-typography-900">{note.text}</p>
  </div>
);

/**
 * A run's saved conversation that staff can comment on, like a shared doc: select any words, press
 * Comment, write, save. Each comment highlights its words and shows under the line it ends on.
 * Comments are never edited or deleted (ally-be keeps them append-only, like feedback).
 */
export const CommentableTranscript: React.FC<Props> = ({
  runRef,
  lines,
  comments: saved,
  youLabel,
  coachNotes = [],
  className = "",
  lineExtra,
}) => {
  const t = en.roleplayLab;
  const c = t.comments;
  const frameRef = useRef<HTMLDivElement>(null);
  const [offer, setOffer] = useState<{ range: TranscriptRange; top: number; left: number } | null>(
    null,
  );
  const [draft, setDraft] = useState<TranscriptRange | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [active, setActive] = useState<string | null>(null);
  // A comment shows the moment it's saved; the refetched run then carries it too.
  const [added, setAdded] = useState<RoleplayLabComment[]>([]);
  const comments = useMemo(() => {
    const known = new Set(saved.map(item => item.id));
    return [...saved, ...added.filter(item => !known.has(item.id))];
  }, [saved, added]);

  const readSelection = useCallback(() => {
    const frame = frameRef.current;
    const selection = window.getSelection();
    if (draftRef.current || !frame || !selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (selection.isCollapsed || !frame.contains(range.commonAncestorContainer)) {
      setOffer(null);
      return;
    }
    const picked = rangeFromSelection(range, frame);
    const trimmed = picked ? trimRange(lines, picked) : null;
    setOffer(trimmed ? { range: trimmed, ...offerPosition(range, frame) } : null);
  }, [lines]);

  useEffect(() => {
    // After the selection settles: mouse, keyboard (shift + arrows) and touch.
    const settle = () => window.setTimeout(readSelection, 0);
    const cleared = () => {
      if (window.getSelection()?.isCollapsed) setOffer(null);
    };
    document.addEventListener("mouseup", settle);
    document.addEventListener("keyup", settle);
    document.addEventListener("touchend", settle);
    document.addEventListener("selectionchange", cleared);
    return () => {
      document.removeEventListener("mouseup", settle);
      document.removeEventListener("keyup", settle);
      document.removeEventListener("touchend", settle);
      document.removeEventListener("selectionchange", cleared);
    };
  }, [readSelection]);

  const marks = useMemo(
    () => marksByLine(lines, [...comments, ...(draft ? [{ ...draft, id: DRAFT }] : [])]),
    [lines, comments, draft],
  );
  // Each comment shows under the line it ends on; one whose line is missing, at the end.
  const { cardsByLine, unplaced } = useMemo(() => {
    const indexOf = new Map(lines.map((line, index) => [line.seq, index]));
    const byLine = new Map<number, RoleplayLabComment[]>();
    const rest: RoleplayLabComment[] = [];
    for (const item of comments) {
      const index = indexOf.get(item.endSeq);
      if (index === undefined) rest.push(item);
      else byLine.set(index, [...(byLine.get(index) ?? []), item]);
    }
    return { cardsByLine: byLine, unplaced: rest };
  }, [lines, comments]);

  const placedNotes = useMemo(() => placeCoachNotes(lines, coachNotes), [lines, coachNotes]);

  const showComment = (id: string) => {
    setActive(id);
    document.getElementById(`lab-comment-${id}`)?.scrollIntoView?.({ block: "nearest" });
  };

  const startComment = () => {
    if (!offer) return;
    setDraft(offer.range);
    setOffer(null);
    window.getSelection()?.removeAllRanges();
  };

  const card = (item: RoleplayLabComment) => (
    <li
      key={item.id}
      id={`lab-comment-${item.id}`}
      aria-label={c.on(preview(item.quote))}
      onMouseEnter={() => setActive(item.id)}
      onMouseLeave={() => setActive(prev => (prev === item.id ? null : prev))}
      className={`rounded-md border-l-2 px-3 py-2 ${
        active === item.id ? "border-amber-500 bg-amber-50" : "border-amber-300 bg-gray-50"
      }`}
    >
      <p className="text-xs text-typography-500">
        {c.by(item.by?.name ?? t.runs.formerUser, formatDateTime(item.createdAt))}
      </p>
      <p className="text-xs italic text-typography-600">{c.on(preview(item.quote))}</p>
      <p className="pt-1 text-sm text-typography-900 whitespace-pre-wrap">{item.body}</p>
    </li>
  );

  return (
    <section className={`${LAB_PANEL.frame} ${className}`} aria-label={t.conversationTitle}>
      <div className={`${LAB_PANEL.title} flex flex-wrap items-baseline justify-between gap-2`}>
        <h2>{t.conversationTitle}</h2>
        <p className="text-xs text-typography-500">
          {comments.length ? `${c.count(comments.length)} · ${c.hint}` : c.hint}
        </p>
      </div>
      <div className={LAB_PANEL.body}>
        {lines.length === 0 ? (
          <p className="text-sm text-typography-500">{t.conversationEmpty}</p>
        ) : (
          <div ref={frameRef} className="relative">
            <ol className="flex flex-col gap-3">
              {lines.map((line, index) => (
                <li key={`${line.seq}-${index}`} className="text-sm">
                  <p
                    className={`select-none text-xs ${
                      line.speaker === "player" ? "text-primary-600" : "text-typography-500"
                    }`}
                  >
                    {line.speaker === "player" ? youLabel : t.character}
                  </p>
                  <p {...{ [LINE_TEXT_ATTR]: line.seq }} className="text-typography-900">
                    {segmentsForLine(line.text, marks.get(index) ?? []).map((segment, i) => {
                      if (!segment.marks.length) {
                        return <React.Fragment key={i}>{segment.text}</React.Fragment>;
                      }
                      const comment = segment.marks.find(id => id !== DRAFT);
                      const lit = active !== null && segment.marks.includes(active);
                      return (
                        <mark
                          key={i}
                          onClick={comment ? () => showComment(comment) : undefined}
                          className={`rounded-sm text-typography-900 ${
                            segment.marks.includes(DRAFT)
                              ? "bg-primary-100"
                              : lit
                                ? "cursor-pointer bg-amber-300"
                                : segment.marks.length > 1
                                  ? "cursor-pointer bg-amber-200"
                                  : "cursor-pointer bg-amber-100"
                          }`}
                        >
                          {segment.text}
                        </mark>
                      );
                    })}
                  </p>
                  {lineExtra?.(line)}
                  {(placedNotes.after.get(index) ?? []).map(note => (
                    <CoachNoteCard key={`coach-${note.seq}`} note={note} />
                  ))}
                  {cardsByLine.has(index) && (
                    <ul className="mt-2 ml-3 flex flex-col gap-2">
                      {(cardsByLine.get(index) ?? []).map(card)}
                    </ul>
                  )}
                  {draft && draft.endSeq === line.seq && (
                    <CommentComposer
                      runRef={runRef}
                      range={draft}
                      quote={quoteOf(lines, draft)}
                      onSaved={comment => {
                        setAdded(prev => [...prev, comment]);
                        setDraft(null);
                        setActive(comment.id);
                      }}
                      onCancel={() => setDraft(null)}
                    />
                  )}
                </li>
              ))}
            </ol>
            {placedNotes.end.map(note => (
              <CoachNoteCard key={`coach-${note.seq}`} note={note} />
            ))}
            {unplaced.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2">{unplaced.map(card)}</ul>
            )}
            {offer && !draft && (
              <div className="absolute z-10" style={{ top: offer.top, left: offer.left }}>
                <DsButton
                  size="sm"
                  aria-label={c.addLabel}
                  // Keep the selection while the button is pressed.
                  onMouseDown={event => event.preventDefault()}
                  onClick={startComment}
                  icon={
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5 fill-current"
                    >
                      <path d="M2 2h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6l-3.5 2.5V12H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" />
                    </svg>
                  }
                >
                  {c.add}
                </DsButton>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

const CommentComposer: React.FC<{
  runRef: string;
  range: TranscriptRange;
  quote: string;
  onSaved: (comment: RoleplayLabComment) => void;
  onCancel: () => void;
}> = ({ runRef, range, quote, onSaved, onCancel }) => {
  const c = en.roleplayLab.comments;
  const [addComment, { isLoading }] = useAddRoleplayLabCommentMutation();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const text = body.trim();
    if (!text) {
      setError(c.needsText);
      return;
    }
    try {
      onSaved(await addComment({ ref: runRef, ...range, body: text }).unwrap());
    } catch {
      setError(c.failed);
    }
  };

  return (
    <form
      aria-label={c.composerLabel}
      className="mt-2 ml-3 flex flex-col gap-2 rounded-md border border-primary-200 bg-white p-3 shadow-sm"
      onSubmit={event => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void save();
        }
      }}
    >
      <p className="text-xs italic text-typography-600">{c.on(preview(quote))}</p>
      <TextArea
        id={`lab-comment-${runRef}-${range.startSeq}-${range.startOffset}`}
        labelText={c.composerLabel}
        hideLabel
        placeholder={c.placeholder}
        rows={3}
        maxLength={COMMENT_MAX_CHARS}
        autoFocus
        value={body}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
          setBody(event.target.value);
          setError(null);
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button kind="primary" size="sm" type="submit" disabled={isLoading}>
          {isLoading ? c.saving : c.save}
        </Button>
        <Button kind="ghost" size="sm" type="button" onClick={onCancel}>
          {c.cancel}
        </Button>
        <span className="text-xs text-typography-500">{c.keys}</span>
      </div>
    </form>
  );
};
