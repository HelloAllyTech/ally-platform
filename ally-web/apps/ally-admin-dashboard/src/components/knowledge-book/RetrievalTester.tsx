import React, { useId, useState } from "react";

import { Button, HelpPopover, Input } from "@ally-ui-mono/design-system";
import { useTryBookQuestionMutation } from "@api";
import type { BookChapter, BookChunk, BookSource, BookTryHit, BookTryResult } from "@api";

import { ChunkRow } from "./ChunkRow";
import { BOOK, fill, plural } from "./copy";

import type { AskCopilot } from "./askCopilot";

const T = BOOK.tester;

/** A score as people read it: 0.612 is "0.61". */
export const scoreText = (similarity: number): string => similarity.toFixed(2);

/** The one line that says what the assistant would do with the question. */
export const decisionLine = (result: BookTryResult): string => {
  switch (result.reason) {
    case "above_threshold":
      return T.decision.answers;
    case "general_allowed":
      return T.decision.general;
    case "below_threshold":
      return fill(T.decision.declines, {
        top: scoreText(result.topSimilarity ?? 0),
        need: scoreText(result.thresholds.declineSimilarity),
      });
    case "no_hits":
      return T.decision.noHits;
    case "meaning_paused":
      return T.decision.paused;
    default:
      return T.decision.unavailable;
  }
};

/** A tester hit as a passage row, so it opens to edit like any other (K8: "open the chunk"). */
const asChunk = (hit: BookTryHit): BookChunk => ({
  id: hit.chunkId,
  documentId: hit.documentId,
  sourceDocumentId: hit.documentId,
  chapterId: hit.chapterId,
  chunkIndex: 0,
  text: hit.text,
  origin: "system",
  indexing: "indexed",
  editedBy: null,
  updatedAt: "",
});

/**
 * The retrieval tester (book plan P8, story K8): type a question and see which passages the
 * assistant would answer from, ranked, with each one's chapter and score, the ones it would use
 * marked, and whether it would answer or say it doesn't know. It reads the assistant's own
 * thresholds on the server and writes no answer, so it costs only the meaning comparison.
 *
 * Folded away until asked for, so the book reads as a book. A result opens to edit like a search
 * result; shared passages stay read-only.
 */
export const RetrievalTester: React.FC<{
  botId: string;
  chapters: BookChapter[];
  sources: BookSource[];
  canEdit: boolean;
  onAskCopilot?: AskCopilot;
}> = ({ botId, chapters, sources, canEdit, onAskCopilot }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<BookTryResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [tryQuestion, trying] = useTryBookQuestionMutation();
  const panelId = useId();

  const run = async () => {
    const question = draft.trim();
    if (!question) return;
    setFailed(false);
    try {
      setResult(await tryQuestion({ id: botId, question }).unwrap());
    } catch {
      setResult(null);
      setFailed(true);
    }
  };

  const editable = (hit: BookTryHit): boolean => {
    if (!canEdit) return false;
    if (chapters.find(c => c.id === hit.chapterId)?.readOnly) return false;
    return !sources.find(s => s.id === hit.documentId)?.shared;
  };

  return (
    <div className="ally-kb__tester" data-testid="retrieval-tester">
      <div className="ally-kb__with-help">
        <Button
          variant="secondary"
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(o => !o)}
        >
          {open ? T.close : T.open}
        </Button>
        <HelpPopover>{T.help}</HelpPopover>
      </div>
      {open && (
        <div id={panelId} className="ally-kb__tester-panel" role="region" aria-label={T.region}>
          <form
            className="ally-kb__search-form"
            onSubmit={event => {
              event.preventDefault();
              void run();
            }}
          >
            <div className="ally-kb__search-input">
              <Input
                aria-label={T.label}
                value={draft}
                maxLength={500}
                placeholder={T.placeholder}
                onChange={event => setDraft(event.target.value)}
              />
            </div>
            <Button variant="secondary" type="submit" disabled={!draft.trim() || trying.isLoading}>
              {trying.isLoading ? T.trying : T.submit}
            </Button>
          </form>

          {failed && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {T.failed}
            </p>
          )}

          {result && (
            <div className="ally-kb__tester-result" data-testid="tester-result">
              <p
                className={`ally-note${
                  result.decision === "answers" ? "" : " ally-note--warn"
                } ally-kb__tester-decision`}
                role="status"
                data-testid="tester-decision"
                data-decision={result.decision}
              >
                {decisionLine(result)}
              </p>
              {result.hits.length > 0 && (
                <>
                  <p className="ds-type-body-compact text-ds-muted">
                    {plural(result.hits.length, T.results)} · {T.estimate}
                  </p>
                  <ol className="ally-kb__chunk-list" aria-label={T.region}>
                    {result.hits.map(hit => (
                      <ChunkRow
                        key={hit.chunkId}
                        botId={botId}
                        chunk={asChunk(hit)}
                        canEdit={editable(hit)}
                        onAskCopilot={onAskCopilot}
                        onReload={() => void run()}
                        meta={
                          <>
                            <span
                              className="ds-type-body-compact text-ds-muted"
                              data-testid="tester-rank"
                            >
                              {fill(T.rank, { n: hit.rank })}
                            </span>
                            <span className="ds-type-body-compact text-ds-muted">
                              {fill(T.score, { score: scoreText(hit.similarity) })}
                            </span>
                            {hit.cited && (
                              <span
                                className="ally-badge ally-kb__badge ally-kb__badge--cited"
                                data-testid="tester-cited"
                              >
                                {T.cited}
                              </span>
                            )}
                            {!hit.strongEnough && (
                              <span className="ds-type-body-compact text-ds-muted">
                                {T.tooWeak}
                              </span>
                            )}
                            <span className="ds-type-body-compact text-ds-muted">
                              {hit.chapterTitle
                                ? fill(BOOK.search.inChapter, { title: hit.chapterTitle })
                                : BOOK.search.unfiledChapter}
                            </span>
                            <span className="ds-type-body-compact text-ds-muted">
                              {fill(BOOK.search.fromSource, { name: hit.documentTitle })}
                            </span>
                          </>
                        }
                      />
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
