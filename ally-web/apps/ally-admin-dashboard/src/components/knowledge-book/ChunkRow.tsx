import React, { useContext, useId, useRef, useState } from "react";

import {
  useAddBookChunkMutation,
  useDeleteBookChunkMutation,
  useEditBookChunkMutation,
} from "@api";
import type { BookChunk, BookEditConflict } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { chunkBadges, excerpt, PASSAGE_MAX } from "./bookState";
import { ConflictView, conflictOf } from "./ConflictView";
import { BOOK, fill } from "./copy";
import { HelpTip } from "./HelpTip";
import { errorMessage, PhoneContext } from "./hooks";
import { InlineConfirm } from "../../pages/AssistantHome/ui/List";
import { HomeSavesContext } from "../../pages/AssistantHome/useHomeField";

import type { AskCopilot } from "./askCopilot";

const BADGE_TEXT = {
  byHand: BOOK.chunk.byHand,
  edited: BOOK.chunk.edited,
  waitingForCredits: BOOK.chunk.waitingForCredits,
  gettingReady: BOOK.chunk.gettingReady,
  failed: BOOK.chunk.failed,
} as const;

/**
 * One passage (K5): its words, whether it is ready, and, for someone who may change it, Edit and
 * Delete. An edit is saved at once and the assistant uses the new words as soon as they are
 * prepared; a second editor's save is refused with both texts (the conflict view). Each change
 * offers Undo through the home's one toast.
 */
export const ChunkRow: React.FC<{
  botId: string;
  chunk: BookChunk;
  /** False for a shared chapter, a Viewer, a phone, or a staff look-in. */
  canEdit: boolean;
  /** Where it is, for search results (chapter and source). */
  meta?: React.ReactNode;
  /** Present on a chapter's list: the box that adds this passage to a bulk selection. */
  selection?: { selected: boolean; onToggle: () => void };
  /** Opens the copilot with this passage attached (P4). Absent: the action isn't shown. */
  onAskCopilot?: AskCopilot;
  /** Reload the chapter (after "Use theirs"). */
  onReload?: () => void;
}> = ({ botId, chunk, canEdit, meta, selection, onAskCopilot, onReload }) => {
  const phone = useContext(PhoneContext);
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [draft, setDraft] = useState(chunk.text);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<BookEditConflict | null>(null);
  const [edit, editing] = useEditBookChunkMutation();
  const [add] = useAddBookChunkMutation();
  const [remove, removing] = useDeleteBookChunkMutation();
  const saves = useContext(HomeSavesContext);
  const textId = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const badges = chunkBadges(chunk);
  const name = excerpt(chunk.text);
  const trimmed = draft.trim();
  const invalid = !trimmed || draft.length > PASSAGE_MAX;

  const close = () => {
    setMode("view");
    setError(null);
    setConflict(null);
    requestAnimationFrame(() => editButton.current?.focus());
  };

  const save = async (chunkId: string = chunk.id, text: string = trimmed) => {
    setError(null);
    try {
      const saved = await edit({ id: botId, chunkId, text }).unwrap();
      setConflict(null);
      setMode("view");
      if (!saved.unchanged) {
        // Undo is another edit: the words from before, as a new passage that replaces this one.
        saves.changed(() => {
          void edit({ id: botId, chunkId: saved.chunk.id, text: chunk.text });
        }, BOOK.chunk.edited_toast);
      }
    } catch (failure) {
      const refused = conflictOf(failure);
      if (refused) return setConflict(refused);
      setError(errorMessage(failure) ?? BOOK.chunk.saveFailed);
    }
  };

  const destroy = async () => {
    setError(null);
    try {
      await remove({ id: botId, chunkId: chunk.id }).unwrap();
      // Undo adds the same words back as a passage typed by hand, in the same chapter.
      saves.changed(() => {
        void add({
          id: botId,
          text: chunk.text,
          chapterId: chunk.chapterId ?? undefined,
        });
      }, BOOK.chunk.deleted);
    } catch (failure) {
      setMode("view");
      setError(errorMessage(failure) ?? BOOK.chunk.saveFailed);
    }
  };

  return (
    <li className="ally-kb__chunk" data-testid={`chunk-${chunk.id}`}>
      {selection && (
        <input
          type="checkbox"
          className="ally-kb__check"
          checked={selection.selected}
          onChange={selection.onToggle}
          aria-label={`${BOOK.chunk.selectOne}: ${name}`}
        />
      )}
      <div className="ally-kb__chunk-main">
        {mode === "edit" ? (
          <form
            className="ally-field"
            onSubmit={event => {
              event.preventDefault();
              if (!invalid) void save();
            }}
          >
            <label htmlFor={textId}>{BOOK.chunk.textLabel}</label>
            <textarea
              id={textId}
              className="ally-input"
              rows={6}
              value={draft}
              maxLength={PASSAGE_MAX + 200}
              autoFocus
              aria-describedby={`${textId}-hint`}
              aria-invalid={draft.length > PASSAGE_MAX || undefined}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Escape") close();
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !invalid) {
                  event.preventDefault();
                  void save();
                }
              }}
            />
            <span id={`${textId}-hint`} className="ally-small">
              {draft.length > PASSAGE_MAX ? BOOK.chunk.tooLong : BOOK.chunk.textHint}{" "}
              {draft.length.toLocaleString()} / {PASSAGE_MAX.toLocaleString()}
            </span>
            {conflict ? (
              <ConflictView
                conflict={conflict}
                busy={editing.isLoading}
                onKeepMine={() => {
                  if (conflict.theirs) void save(conflict.theirs.chunkId, conflict.yours);
                }}
                onUseTheirs={() => {
                  close();
                  onReload?.();
                }}
              />
            ) : (
              <div className="ally-btn-row">
                <Button
                  variant={ButtonVariant.PRIMARY}
                  type="submit"
                  disabled={invalid || editing.isLoading}
                >
                  {editing.isLoading ? BOOK.chunk.saving : BOOK.chunk.save}
                </Button>
                <Button variant={ButtonVariant.TERTIARY} type="button" onClick={close}>
                  {BOOK.chunk.cancel}
                </Button>
              </div>
            )}
          </form>
        ) : (
          <p className="ally-kb__chunk-text">{chunk.text}</p>
        )}

        {mode !== "edit" && (
          <div className="ally-kb__chunk-meta">
            {badges.map(badge => (
              <span
                key={badge}
                className={`ally-badge ally-kb__badge ally-kb__badge--${badge}`}
                data-testid={`chunk-badge-${badge}`}
              >
                {BADGE_TEXT[badge]}
              </span>
            ))}
            {meta}
          </div>
        )}

        {chunk.indexing === "waiting" && chunk.origin !== "system" && mode !== "edit" && (
          <p className="ally-small" role="status">
            {chunk.origin === "edited" ? BOOK.chunk.waitingNote : BOOK.chunk.waitingNoteNew}
          </p>
        )}

        {mode === "delete" && (
          <InlineConfirm
            question={BOOK.chunk.deleteQuestion}
            confirmLabel={BOOK.chunk.deleteConfirm}
            cancelLabel={BOOK.chunk.keep}
            onConfirm={() => void destroy()}
            onCancel={close}
          />
        )}
        {error && (
          <p className="ally-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {mode === "view" && (canEdit || onAskCopilot) && (
        <div className="ally-kb__chunk-actions">
          {canEdit && (
            <>
              <Button
                ref={editButton}
                variant={ButtonVariant.TERTIARY}
                size="sm"
                type="button"
                aria-label={fill(BOOK.chunk.editLabel, { text: name })}
                onClick={() => {
                  setDraft(chunk.text);
                  setMode("edit");
                }}
              >
                {BOOK.chunk.edit}
              </Button>
              <Button
                variant={ButtonVariant.TEXT}
                size="sm"
                type="button"
                disabled={removing.isLoading}
                aria-label={fill(BOOK.chunk.deleteLabel, { text: name })}
                onClick={() => setMode("delete")}
              >
                {BOOK.chunk.delete}
              </Button>
            </>
          )}
          {onAskCopilot && (
            <span className="ally-kb__with-help">
              <Button
                variant={ButtonVariant.TEXT}
                size="sm"
                type="button"
                aria-label={fill(
                  phone ? BOOK.chunk.askCopilotLabel : BOOK.chunk.doesntBelongLabel,
                  {
                    text: name,
                  },
                )}
                onClick={() => onAskCopilot(chunk, phone ? "fix" : "misplaced")}
              >
                {phone ? BOOK.chunk.askCopilot : BOOK.chunk.doesntBelong}
              </Button>
              {!phone && (
                <HelpTip label={BOOK.chunk.doesntBelongHelp} name={BOOK.chunk.doesntBelong} />
              )}
            </span>
          )}
        </div>
      )}
    </li>
  );
};
