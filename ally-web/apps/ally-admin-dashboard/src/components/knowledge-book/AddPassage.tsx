import React, { useId, useState } from "react";

import { Button, Dropdown, Field, Textarea } from "@ally-ui-mono/design-system";
import { useAddBookChunkMutation } from "@api";
import type { BookChapter } from "@api";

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
          variant="secondary"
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
          <Field
            label={BOOK.addPassage.label}
            id={textId}
            hint={BOOK.addPassage.hint}
            error={text.length > PASSAGE_MAX ? BOOK.chunk.tooLong : undefined}
          >
            <Textarea
              rows={5}
              value={text}
              autoFocus
              maxLength={PASSAGE_MAX + 200}
              onChange={event => setText(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Escape") setOpen(false);
              }}
            />
          </Field>
          {chapters && chapters.length > 0 && (
            <Field label={BOOK.addPassage.chapterLabel}>
              <Dropdown
                value={chosen}
                options={[
                  { value: "", label: BOOK.addPassage.chapterAuto },
                  ...chapters.map(chapter => ({ value: chapter.id, label: chapter.title })),
                ]}
                onValueChange={setChosen}
              />
            </Field>
          )}
          <div className="ally-btn-row">
            <Button variant="primary" type="submit" disabled={invalid || state.isLoading}>
              {state.isLoading ? BOOK.chunk.saving : BOOK.addPassage.submit}
            </Button>
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              {BOOK.chunk.cancel}
            </Button>
          </div>
        </form>
      )}
      {note && (
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
