import { useEffect } from "react";

import { NoteCard } from "./NoteCard";
import { COPY } from "../../copy";
import { Sheet } from "../Sheet";
import { SyncLine } from "../SyncLine";

import type { NoteWithPlace } from "./useAnnotations";

const N = COPY.notes;

/**
 * The chapter's Notes panel (PLAN §9.11): every highlight and note on this chapter,
 * in reading order, with the ones whose passage was rewritten kept at the end under
 * "This passage has changed".
 */
export const NotesPanel = ({
  open,
  notes,
  focusId,
  onClose,
  onGoTo,
  onEdit,
  onDelete,
}: {
  open: boolean;
  notes: NoteWithPlace[];
  focusId: string | null;
  onClose: () => void;
  onGoTo: (n: NoteWithPlace) => void;
  onEdit: (n: NoteWithPlace) => void;
  onDelete: (n: NoteWithPlace) => void;
}) => {
  const placed = notes
    .filter(n => n.status === "ok" && n.place)
    .sort((a, b) => a.place!.start - b.place!.start);
  const changed = notes
    .filter(n => !(n.status === "ok" && n.place))
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const ordered = [...placed, ...changed];

  useEffect(() => {
    if (!open || !focusId) return;
    document.getElementById(`book-note-${focusId}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, focusId]);

  return (
    <Sheet open={open} onClose={onClose} label={N.panelTitle} side="right" closeLabel={N.close}>
      {ordered.length === 0 ? (
        <div className="book-notes-empty">
          <p>{N.panelEmpty}</p>
          <p className="book-notes-empty__hint">{N.panelEmptyHint}</p>
        </div>
      ) : (
        <ul className="book-notelist ph-no-capture">
          {ordered.map(n => (
            <NoteCard
              key={n.id}
              note={n}
              focused={n.id === focusId}
              onGoTo={() => onGoTo(n)}
              onEdit={() => onEdit(n)}
              onDelete={() => onDelete(n)}
            />
          ))}
        </ul>
      )}
      <SyncLine />
    </Sheet>
  );
};
