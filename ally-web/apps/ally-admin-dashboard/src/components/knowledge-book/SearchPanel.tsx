import React, { useEffect, useState } from "react";

import { Button, Dropdown, Field, Input } from "@ally-ui-mono/design-system";
import { useSearchBookQuery } from "@api";
import type { BookChapter, BookSearchHit, BookSearchStatus, BookSource } from "@api";

import { sourceName } from "./bookState";
import { ChunkRow } from "./ChunkRow";
import { BOOK, fill } from "./copy";
import { ListSkeleton } from "../../pages/AssistantHome/ui/List";

import type { AskCopilot } from "./askCopilot";

/**
 * Search the book by words and meaning (K7). One box, filters for chapter, source and status. It
 * runs when asked (Enter or Search), not on every key, because meaning search uses a little of the
 * author's credits. With no credits it falls back to exact words and says so, then goes back to full search
 * by itself when credits return. Each result names its chapter and source and can be opened to
 * edit in place.
 */
export const SearchPanel: React.FC<{
  botId: string;
  chapters: BookChapter[];
  sources: BookSource[];
  canEdit: boolean;
  onAskCopilot?: AskCopilot;
  /** Tells the screen whether a search is showing, so it can hold the chapter map back. */
  onActive?: (active: boolean) => void;
}> = ({ botId, chapters, sources, canEdit, onAskCopilot, onActive }) => {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [status, setStatus] = useState<"" | BookSearchStatus>("");
  const result = useSearchBookQuery(
    {
      id: botId,
      q,
      chapterId: chapterId || undefined,
      documentId: documentId || undefined,
      status: status || undefined,
    },
    { skip: !q },
  );

  useEffect(() => onActive?.(Boolean(q)), [q, onActive]);

  const chapterOf = (hit: BookSearchHit) => chapters.find(c => c.id === hit.chapterId);
  const editable = (hit: BookSearchHit): boolean => {
    if (!canEdit) return false;
    const chapter = chapterOf(hit);
    if (chapter?.readOnly) return false;
    const source = sources.find(s => s.id === (hit.sourceDocumentId || hit.documentId));
    return !source?.shared;
  };

  const hits = result.data?.hits ?? [];
  const meaning = result.data?.meaning;

  return (
    <div className="ally-kb__search" role="search" aria-label={BOOK.search.region}>
      <form
        className="ally-kb__search-form"
        onSubmit={event => {
          event.preventDefault();
          setQ(draft.trim());
        }}
      >
        <div className="ally-kb__search-input">
          <Input
            type="search"
            aria-label={BOOK.search.label}
            value={draft}
            maxLength={500}
            placeholder={BOOK.search.placeholder}
            onChange={event => setDraft(event.target.value)}
          />
        </div>
        <Button variant="secondary" type="submit" disabled={!draft.trim()}>
          {BOOK.search.submit}
        </Button>
        {q && (
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              setDraft("");
              setQ("");
            }}
          >
            {BOOK.search.clear}
          </Button>
        )}
      </form>

      <div className="ally-kb__filters">
        <div className="ally-kb__filter">
          <Field label={BOOK.search.chapter}>
            <Dropdown
              value={chapterId}
              options={[
                { value: "", label: BOOK.search.any },
                ...chapters.map(chapter => ({ value: chapter.id, label: chapter.title })),
              ]}
              onValueChange={setChapterId}
            />
          </Field>
        </div>
        <div className="ally-kb__filter">
          <Field label={BOOK.search.source}>
            <Dropdown
              value={documentId}
              options={[
                { value: "", label: BOOK.search.any },
                ...sources
                  .filter(s => !s.archived)
                  .map(source => ({ value: source.id, label: sourceName(source) })),
              ]}
              onValueChange={setDocumentId}
            />
          </Field>
        </div>
        <div className="ally-kb__filter">
          <Field label={BOOK.search.status}>
            <Dropdown
              value={status}
              options={[
                { value: "", label: BOOK.search.any },
                { value: "indexed", label: BOOK.search.statusReady },
                { value: "waiting", label: BOOK.search.statusWaiting },
              ]}
              onValueChange={value => setStatus(value as "" | BookSearchStatus)}
            />
          </Field>
        </div>
      </div>

      {q && meaning === "paused" && (
        <p className="ally-note ally-note--warn" role="status" data-testid="meaning-paused">
          <strong>{BOOK.search.meaningPaused}.</strong> {BOOK.search.meaningPausedNote}
        </p>
      )}
      {q && meaning === "unavailable" && (
        <p className="ally-note ally-note--warn" role="status" data-testid="meaning-unavailable">
          {BOOK.search.meaningUnavailable}
        </p>
      )}

      {q && result.isFetching && !result.data ? (
        <ListSkeleton rows={3} />
      ) : q && result.isError ? (
        <div role="alert" className="ally-kb__state">
          <p className="ally-error-gap ds-type-caption text-ds-danger">{BOOK.search.failed}</p>
          <Button variant="secondary" type="button" onClick={result.refetch}>
            {BOOK.retry}
          </Button>
        </div>
      ) : q && result.data ? (
        hits.length ? (
          <>
            <p
              className="ds-type-body-compact text-ds-muted"
              role="status"
              data-testid="search-count"
            >
              {hits.length === 1
                ? BOOK.search.resultsOne
                : fill(BOOK.search.results, { n: hits.length })}
            </p>
            <ul className="ally-kb__chunk-list" aria-label={BOOK.search.label}>
              {hits.map(hit => {
                const chapter = chapterOf(hit);
                return (
                  <ChunkRow
                    key={hit.id}
                    botId={botId}
                    chunk={hit}
                    canEdit={editable(hit)}
                    onAskCopilot={onAskCopilot}
                    onReload={result.refetch}
                    meta={
                      <>
                        <span className="ds-type-body-compact text-ds-muted">
                          {hit.chapterTitle
                            ? fill(BOOK.search.inChapter, { title: hit.chapterTitle })
                            : BOOK.search.unfiledChapter}
                          {chapter?.readOnly ? ` · ${BOOK.chapter.shared}` : ""}
                        </span>
                        <span className="ds-type-body-compact text-ds-muted">
                          {fill(BOOK.search.fromSource, { name: hit.documentTitle })}
                        </span>
                        <span className="ds-type-body-compact text-ds-muted">
                          {hit.matchedBy
                            .map(m =>
                              m === "words" ? BOOK.search.matchedWords : BOOK.search.matchedMeaning,
                            )
                            .join(" · ")}
                        </span>
                      </>
                    }
                  />
                );
              })}
            </ul>
          </>
        ) : (
          <p className="ds-type-body-compact text-ds-muted" role="status">
            {fill(BOOK.search.none, { q })}
          </p>
        )
      ) : null}
    </div>
  );
};
