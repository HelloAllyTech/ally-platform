import { useState } from "react";

import { History, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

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
          <Button variant="link" size="sm" onClick={onGoTo}>
            {N.goTo}
          </Button>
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
        <Button
          variant="link"
          size="sm"
          icon={<Pencil aria-hidden="true" size={14} />}
          onClick={onEdit}
        >
          {note.body ? N.editNote : N.addNote}
        </Button>
        {confirming ? (
          <span className="book-notecard__confirm" role="group" aria-label={N.deleteConfirm}>
            <span>{N.deleteConfirm}</span>
            <Button variant="danger" size="sm" onClick={onDelete}>
              {N.deleteYes}
            </Button>
            <Button variant="link" size="sm" onClick={() => setConfirming(false)}>
              {N.deleteNo}
            </Button>
          </span>
        ) : (
          <Button
            variant="link"
            size="sm"
            icon={<Trash2 aria-hidden="true" size={14} />}
            onClick={() => (note.body ? setConfirming(true) : onDelete())}
          >
            {N.delete}
          </Button>
        )}
      </div>
    </li>
  );
};
