import React, { useId, useState } from "react";

import { useAddBookChunkMutation } from "@api";
import type { BookChapter } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { PASSAGE_MAX } from "./bookState";
import { BOOK } from "./copy";
import { errorMessage } from "./hooks";

/**
 * Add a passage by typing it (K5). The system decides where it belongs unless a chapter is given
 * (the box inside an open chapter) or picked. Saved even with no credits: the answer says it is
 * waiting for credits and the passage shows that.
 */
export const AddPassage: React.FC<{
  botId: string;
  /** Own chapters to pick from. Absent when the chapter is fixed. */
  chapters?: BookChapter[];
  chapterId?: string;
}> = ({ botId, chapters, chapterId }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [add, state] = useAddBookChunkMutation();
  const textId = useId();
  const chapterField = useId();
  const trimmed = text.trim();
  const invalid = !trimmed || text.length > PASSAGE_MAX;

  const submit = async () => {
    setError(null);
    setNote(null);
    try {
      const saved = await add({
        id: botId,
        text: trimmed,
        chapterId: chapterId ?? (chosen || undefined),
      }).unwrap();
      setText("");
      setChosen("");
      setOpen(false);
      setNote(saved.waitingForCredits ? BOOK.chunk.waitingNoteNew : BOOK.addPassage.added);
    } catch (failure) {
      setError(errorMessage(failure) ?? BOOK.chunk.saveFailed);
    }
  };

  return (
    <div className="ally-kb__add" data-testid="add-passage">
      {!open ? (
        <Button
          variant={ButtonVariant.TERTIARY}
          size="sm"
          type="button"
          onClick={() => {
            setNote(null);
            setOpen(true);
          }}
        >
          {BOOK.addPassage.open}
        </Button>
      ) : (
        <form
          className="ally-field"
          onSubmit={event => {
            event.preventDefault();
            if (!invalid) void submit();
          }}
        >
          <label htmlFor={textId}>{BOOK.addPassage.label}</label>
          <textarea
            id={textId}
            className="ally-input"
            rows={5}
            value={text}
            autoFocus
            maxLength={PASSAGE_MAX + 200}
            aria-describedby={`${textId}-hint`}
            aria-invalid={text.length > PASSAGE_MAX || undefined}
            onChange={event => setText(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Escape") setOpen(false);
            }}
          />
          <span id={`${textId}-hint`} className="ally-small">
            {text.length > PASSAGE_MAX ? BOOK.chunk.tooLong : BOOK.addPassage.hint}
          </span>
          {chapters && chapters.length > 0 && (
            <>
              <label htmlFor={chapterField}>{BOOK.addPassage.chapterLabel}</label>
              <select
                id={chapterField}
                className="ally-input ally-input--compact"
                value={chosen}
                onChange={event => setChosen(event.target.value)}
              >
                <option value="">{BOOK.addPassage.chapterAuto}</option>
                {chapters.map(chapter => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
            </>
          )}
          <div className="ally-btn-row">
            <Button
              variant={ButtonVariant.PRIMARY}
              type="submit"
              disabled={invalid || state.isLoading}
            >
              {state.isLoading ? BOOK.chunk.saving : BOOK.addPassage.submit}
            </Button>
            <Button variant={ButtonVariant.TERTIARY} type="button" onClick={() => setOpen(false)}>
              {BOOK.chunk.cancel}
            </Button>
          </div>
        </form>
      )}
      {note && (
        <p className="ally-small" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
