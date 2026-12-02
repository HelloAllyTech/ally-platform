import { useState } from "react";

import { COPY } from "../../copy";
import { NOTE_BODY_MAX } from "../../state/bookLocalState";
import { Sheet } from "../Sheet";

const N = COPY.notes;

/** A note's text, in a sheet from the bottom of the screen (a modal: focus is kept inside, Esc closes). */
export const NoteEditor = ({
  quote,
  initial,
  onSave,
  onClose,
}: {
  quote: string;
  initial?: string | null;
  onSave: (body: string) => void;
  onClose: () => void;
}) => {
  const [text, setText] = useState(initial ?? "");
  const editing = !!initial;
  const trimmed = text.trim();
  const left = NOTE_BODY_MAX - text.length;
  return (
    <Sheet
      open
      onClose={onClose}
      label={editing ? N.editorTitleEdit : N.editorTitleNew}
      side="bottom"
      closeLabel={N.cancel}
    >
      <form
        className="book-noteform ph-no-capture"
        onSubmit={e => {
          e.preventDefault();
          if (trimmed && left >= 0) onSave(trimmed);
        }}
      >
        <p className="book-noteform__quote-label">{N.editorQuote}</p>
        <blockquote className="book-noteform__quote">{quote}</blockquote>
        <label className="book-noteform__label" htmlFor="book-note-text">
          {N.editorLabel}
        </label>
        <textarea
          id="book-note-text"
          className="book-noteform__text"
          data-autofocus
          rows={5}
          value={text}
          placeholder={N.editorPlaceholder}
          onChange={e => setText(e.target.value)}
        />
        <p
          className="book-noteform__count"
          data-over={left < 0 ? "true" : "false"}
          aria-live="polite"
        >
          {left < 0 ? `${-left} too many characters` : N.editorRemaining(left)}
        </p>
        <div className="book-noteform__actions">
          <button type="button" className="book-textbtn" onClick={onClose}>
            {N.cancel}
          </button>
          <button type="submit" className="book-button" disabled={!trimmed || left < 0}>
            {N.save}
          </button>
        </div>
      </form>
    </Sheet>
  );
};
