import React, { useMemo, useState } from "react";

import { useDeleteBookChunkMutation, useGetBookChapterChunksQuery } from "@api";
import type { BookChapter } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { AddPassage } from "./AddPassage";
import { ChunkRow } from "./ChunkRow";
import { BOOK, fill } from "./copy";
import { InlineConfirm, ListSkeleton } from "../../pages/AssistantHome/ui/List";

import type { AskCopilot } from "./askCopilot";

/**
 * The passages of one open chapter (K1, K5, K6), in reading order. A shared chapter is read-only:
 * no boxes, no Edit, no Add. For someone who may change the chapter, boxes select passages and
 * "Delete N" asks once, with the count, before removing them together (K6).
 */
export const ChunkList: React.FC<{
  botId: string;
  chapter: BookChapter;
  canEdit: boolean;
  onAskCopilot?: AskCopilot;
}> = ({ botId, chapter, canEdit, onAskCopilot }) => {
  const query = useGetBookChapterChunksQuery({ id: botId, chapterId: chapter.id });
  const [remove] = useDeleteBookChunkMutation();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const editable = canEdit && !chapter.readOnly;
  const chunks = useMemo(() => query.data?.chunks ?? [], [query.data]);
  // A passage that has since been replaced or removed can't stay selected.
  const selected = chunks.filter(chunk => picked.has(chunk.id));

  const toggle = (id: string) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const deleteSelected = async () => {
    setConfirming(false);
    const targets = [...selected];
    const results = await Promise.allSettled(
      targets.map(chunk => remove({ id: botId, chunkId: chunk.id }).unwrap()),
    );
    const failed = results.filter(r => r.status === "rejected").length;
    const done = targets.length - failed;
    setPicked(new Set());
    setMessage(
      failed ? fill(BOOK.bulk.partial, { done, failed }) : fill(BOOK.bulk.done, { n: done }),
    );
  };

  if (query.isLoading) return <ListSkeleton rows={3} />;
  if (query.isError) {
    return (
      <div className="ally-kb__state" role="alert">
        <p className="ally-error">{BOOK.chapter.chunksFailed}</p>
        <Button variant={ButtonVariant.TERTIARY} size="sm" type="button" onClick={query.refetch}>
          {BOOK.retry}
        </Button>
      </div>
    );
  }

  return (
    <div className="ally-kb__chunks">
      {editable && chunks.length > 0 && (
        <div
          className="ally-kb__bulk"
          role="group"
          aria-label={fill(BOOK.chunk.label, { title: chapter.title })}
        >
          <label className="ally-kb__select-all">
            <input
              type="checkbox"
              checked={selected.length > 0 && selected.length === chunks.length}
              ref={el => {
                if (el) el.indeterminate = selected.length > 0 && selected.length < chunks.length;
              }}
              onChange={event =>
                setPicked(event.target.checked ? new Set(chunks.map(c => c.id)) : new Set())
              }
              aria-label={fill(BOOK.chunk.selectAll, { title: chapter.title })}
            />
            <span className="ally-small" aria-live="polite">
              {selected.length ? fill(BOOK.bulk.selected, { n: selected.length }) : ""}
            </span>
          </label>
          {selected.length > 0 && !confirming && (
            <>
              <Button
                variant={ButtonVariant.DESTRUCTIVE}
                size="sm"
                type="button"
                onClick={() => setConfirming(true)}
              >
                {fill(BOOK.bulk.delete, { n: selected.length })}
              </Button>
              <Button
                variant={ButtonVariant.TEXT}
                size="sm"
                type="button"
                onClick={() => setPicked(new Set())}
              >
                {BOOK.bulk.clear}
              </Button>
            </>
          )}
        </div>
      )}
      {confirming && (
        <InlineConfirm
          question={fill(BOOK.bulk.question, { n: selected.length })}
          confirmLabel={fill(BOOK.bulk.confirm, { n: selected.length })}
          cancelLabel={BOOK.bulk.keep}
          onConfirm={() => void deleteSelected()}
          onCancel={() => setConfirming(false)}
        />
      )}
      {message && (
        <p className="ally-small" role="status">
          {message}
        </p>
      )}
      {chunks.length ? (
        <ul
          className="ally-kb__chunk-list"
          aria-label={fill(BOOK.chunk.label, { title: chapter.title })}
        >
          {chunks.map(chunk => (
            <ChunkRow
              key={chunk.id}
              botId={botId}
              chunk={chunk}
              canEdit={editable}
              selection={
                editable
                  ? { selected: picked.has(chunk.id), onToggle: () => toggle(chunk.id) }
                  : undefined
              }
              onAskCopilot={onAskCopilot}
              onReload={query.refetch}
            />
          ))}
        </ul>
      ) : (
        <p className="ally-small">{BOOK.chapter.noPassages}</p>
      )}
      {editable && <AddPassage botId={botId} chapterId={chapter.id} />}
    </div>
  );
};
