import React, { useId, useState } from "react";

import { HelpPopover, RowButton } from "@ally-ui-mono/design-system";
import type { BookChapter, BookChapters } from "@api";

import { AddPassage } from "./AddPassage";
import { ChunkList } from "./ChunkList";
import { BOOK, fill, plural } from "./copy";

import type { AskCopilot } from "./askCopilot";

/**
 * "What this covers: …" once. ally-be's chaptering prompt already starts an English description
 * with those words, so they are added only when the description does not carry them (another
 * language, or an older row). Found in the browser as "What this covers: What this covers: …".
 */
export const coversLine = (description: string | null | undefined): string | null => {
  const text = description?.trim();
  if (!text) return null;
  return /^what this covers\s*:/i.test(text) ? text : fill(BOOK.chapter.whatItCovers, { text });
};

/**
 * One chapter (K1): its title, what it covers, its count and state, as a disclosure that opens its
 * passages. A shared chapter says so in words (not only a colour) and names where it comes from;
 * it is read-only here. "New" stays until the chapter has been opened.
 */
const ChapterRow: React.FC<{
  botId: string;
  chapter: BookChapter;
  isNew: boolean;
  open: boolean;
  canEdit: boolean;
  onToggle: () => void;
  onAskCopilot?: AskCopilot;
}> = ({ botId, chapter, isNew, open, canEdit, onToggle, onAskCopilot }) => {
  const panel = useId();
  // One line under the title: what it covers, where it is shared from, what is waiting.
  const sentences = [
    coversLine(chapter.description),
    chapter.readOnly && chapter.sharedFrom
      ? fill(BOOK.chapter.sharedFrom, { name: chapter.sharedFrom })
      : null,
    chapter.waiting > 0 ? fill(BOOK.chapter.waiting, { n: chapter.waiting }) : null,
  ]
    .filter((part): part is string => Boolean(part))
    .map(part => part.replace(/\.$/, ""));
  return (
    <li className="ally-kb__chapter" data-testid={`chapter-${chapter.id}`}>
      <h4 className="ally-kb__chapter-head">
        <RowButton aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span className="ally-kb__chapter-toggle">
            <span className="ally-kb__chevron" aria-hidden="true">
              {open ? "▾" : "▸"}
            </span>
            <span className="ally-kb__chapter-title">{chapter.title}</span>
            {isNew && (
              <span
                className="ally-badge ally-kb__badge ally-kb__badge--new"
                data-testid="badge-new"
              >
                {BOOK.chapter.isNew}
              </span>
            )}
            {chapter.readOnly && (
              <span
                className="ally-badge ally-kb__badge ally-kb__badge--shared"
                data-testid="badge-shared"
              >
                {BOOK.chapter.shared}
              </span>
            )}
            <span className="ally-kb__chapter-count ds-type-body-compact text-ds-muted">
              {plural(chapter.chunks, BOOK.chapter.count)}
            </span>
          </span>
        </RowButton>
      </h4>
      {sentences.length > 0 && (
        <p className="ally-kb__chapter-sub ds-type-body-compact text-ds-muted">
          {sentences.join(". ")}.
        </p>
      )}
      <div id={panel} hidden={!open} className="ally-kb__chapter-body">
        {open && (
          <>
            {chapter.readOnly && <p className="ally-note">{BOOK.chapter.sharedNote}</p>}
            <ChunkList
              botId={botId}
              chapter={chapter}
              canEdit={canEdit}
              onAskCopilot={onAskCopilot}
            />
          </>
        )}
      </div>
    </li>
  );
};

/**
 * The chapter map (K1, K4): the system's chapters, own first, then shared ones. The author reads
 * and searches it; nothing here drags, renames or moves a chapter (the system keeps the map).
 */
export const ChapterTree: React.FC<{
  botId: string;
  book: BookChapters;
  canEdit: boolean;
  newIds: ReadonlySet<string>;
  seen: ReadonlySet<string>;
  onSeen: (id: string) => void;
  onAskCopilot?: AskCopilot;
}> = ({ botId, book, canEdit, newIds, seen, onSeen, onAskCopilot }) => {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const own = book.chapters.filter(c => !c.readOnly);
  const shared = book.chapters.filter(c => c.readOnly);

  const toggle = (id: string) => {
    setOpen(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    onSeen(id);
  };

  const rows = (list: BookChapter[]) =>
    list.map(chapter => (
      <ChapterRow
        key={chapter.id}
        botId={botId}
        chapter={chapter}
        isNew={newIds.has(chapter.id) && !seen.has(chapter.id)}
        open={open.has(chapter.id)}
        canEdit={canEdit}
        onToggle={() => toggle(chapter.id)}
        onAskCopilot={onAskCopilot}
      />
    ));

  return (
    <div className="ally-kb__tree" data-testid="chapter-tree">
      <p className="ds-type-body-compact text-ds-muted ally-kb__tree-note">
        {BOOK.chapter.systemMade}
      </p>
      {own.length > 0 && (
        <ul className="ally-kb__chapters" aria-label={BOOK.chapter.treeLabel}>
          {rows(own)}
        </ul>
      )}
      {shared.length > 0 && (
        <>
          <h3 className="ally-home__subhead ally-kb__shared-head">
            {BOOK.chapter.shared}
            <HelpPopover>{BOOK.chapter.sharedHelp}</HelpPopover>
          </h3>
          <ul className="ally-kb__chapters" aria-label={BOOK.chapter.shared}>
            {rows(shared)}
          </ul>
        </>
      )}
      {book.unfiled > 0 && (
        <p className="ally-note" data-testid="unfiled">
          {plural(book.unfiled, BOOK.chapter.unfiled)}. {BOOK.chapter.unfiledHelp}
        </p>
      )}
      {canEdit && <AddPassage botId={botId} chapters={own} />}
    </div>
  );
};
