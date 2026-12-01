import { useState } from "react";

import { History, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

import { COPY } from "../../copy";

import type { LocalNote } from "../../state/bookLocalState";

const N = COPY.notes;

/**
 * One highlight or note: the passage, the reader's words, and what they can do with
 * it. A passage that has since been rewritten says so plainly and keeps everything.
 */
export const NoteCard = ({
  note,
  onGoTo,
  openTo,
  onEdit,
  onDelete,
  focused,
}: {
  note: LocalNote;
  /** Scroll the chapter to the passage; omitted where the chapter isn't open. */
  onGoTo?: () => void;
  /** From My notes: open the chapter and bring this passage into view. */
  openTo?: string;
  onEdit: () => void;
  onDelete: () => void;
  focused?: boolean;
}) => {
  const [confirming, setConfirming] = useState(false);
  const orphaned = note.status === "orphaned";
  return (
    <li
      className="book-notecard"
      data-orphaned={orphaned ? "true" : "false"}
      data-focused={focused ? "true" : "false"}
      id={`book-note-${note.id}`}
    >
      {orphaned && (
        <p className="book-notecard__changed">
          <History aria-hidden="true" size={14} />
          <span>
            <strong>{N.changed}</strong> {N.changedHint}
          </span>
        </p>
      )}
      <blockquote className="book-notecard__quote" aria-label={N.quoteLabel}>
        {note.anchor.exact}
      </blockquote>
      {note.body ? (
        <p className="book-notecard__body">{note.body}</p>
      ) : (
        <p className="book-notecard__kind">{N.highlightOnly}</p>
      )}
      <div className="book-notecard__actions">
        {onGoTo && !orphaned && (
          <button type="button" className="book-textbtn book-textbtn--small" onClick={onGoTo}>
            {N.goTo}
          </button>
        )}
        {openTo && (
          <Link
            className="book-textbtn book-textbtn--small"
            to={openTo}
            state={orphaned ? null : { noteId: note.id }}
          >
            {N.openChapter}
          </Link>
        )}
        <button type="button" className="book-textbtn book-textbtn--small" onClick={onEdit}>
          <Pencil aria-hidden="true" size={14} />
          {note.body ? N.editNote : N.addNote}
        </button>
        {confirming ? (
          <span className="book-notecard__confirm" role="group" aria-label={N.deleteConfirm}>
            <span>{N.deleteConfirm}</span>
            <button
              type="button"
              className="book-textbtn book-textbtn--small book-textbtn--danger"
              onClick={onDelete}
            >
              {N.deleteYes}
            </button>
            <button
              type="button"
              className="book-textbtn book-textbtn--small"
              onClick={() => setConfirming(false)}
            >
              {N.deleteNo}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="book-textbtn book-textbtn--small"
            onClick={() => (note.body ? setConfirming(true) : onDelete())}
          >
            <Trash2 aria-hidden="true" size={14} />
            {N.delete}
          </button>
        )}
      </div>
    </li>
  );
};
