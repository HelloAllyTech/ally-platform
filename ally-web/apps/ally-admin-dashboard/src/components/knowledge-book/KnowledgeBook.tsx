import React, { useEffect, useRef, useState } from "react";

import { Button, Card, TabStrip } from "@ally-ui-mono/design-system";
import { useGetBookChaptersQuery, useGetBookRegroupQuery, useGetBookSourcesQuery } from "@api";

import { AddSource } from "./AddSource";
import { isBusy, latestSummary, newChapterIds, sourceState } from "./bookState";
import { ChapterTree } from "./ChapterTree";
import { BOOK } from "./copy";
import { PHONE_QUERY, PhoneContext, useMedia, useSeen } from "./hooks";
import { Reorganise, regroupWorkingLabel } from "./Reorganise";
import { REORGANISE } from "./reorganiseCopy";
import { RetrievalTester } from "./RetrievalTester";
import { SearchPanel } from "./SearchPanel";
import { SourcesList } from "./SourcesList";
import { UploadSummary } from "./UploadSummary";
import { WorkingIndicator } from "./WorkingIndicator";
import { Group } from "../../pages/AssistantHome/fields";
import { Review } from "../../pages/AssistantHome/sections/KnowledgeTools";
import { HelpToggle } from "../../pages/AssistantHome/ui/Help";
import { ListSkeleton } from "../../pages/AssistantHome/ui/List";

import type { AskCopilot } from "./askCopilot";

import "./knowledgeBook.css";

/** How often to ask for progress while a source is being read. */
export const WORKING_POLL_MS = 3000;

type View = "chapters" | "sources";

/**
 * The assistant book's knowledge screen (P3, stories K1 to K8, K12): a chapter map the system
 * keeps, passages to read, fix and add by hand, a search box for words and meaning, and one
 * Sources list. It renders only for an assistant with the book on (see `KnowledgeBookGate`).
 *
 * On a phone it is for reading and searching (D13): no editing and no Sources list, and where a
 * copilot is wired in, "Ask the copilot to fix this" covers edits. `onAskCopilot` is that wire: it
 * opens the copilot panel (P4) with a passage attached. Without it the actions are left out.
 */
export const KnowledgeBook: React.FC<{
  botId: string;
  /** Editors and Authors change knowledge; everyone else reads. */
  canEdit: boolean;
  onAskCopilot?: AskCopilot;
}> = ({ botId, canEdit, onAskCopilot }) => {
  const phone = useMedia(PHONE_QUERY);
  const editing = canEdit && !phone;
  const [view, setView] = useState<View>("chapters");
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [searching, setSearching] = useState(false);
  const [poll, setPoll] = useState(0);
  const chapters = useGetBookChaptersQuery(botId, { pollingInterval: poll });
  const sources = useGetBookSourcesQuery(botId, { pollingInterval: poll });
  // P9: a "Reorganise" in flight is polled like a source being read, and locks editing.
  const [regroupPoll, setRegroupPoll] = useState(0);
  const regroupQuery = useGetBookRegroupQuery(botId, { pollingInterval: regroupPoll });
  const regroup = regroupQuery.data?.regroup ?? null;
  const regroupLabel = regroupWorkingLabel(regroup);
  const regroupLocked = Boolean(regroup?.locked);
  const regroupRunning = Boolean(regroupLabel);
  const wasRegrouping = useRef(false);
  useEffect(() => {
    setRegroupPoll(regroupRunning ? WORKING_POLL_MS : 0);
    if (wasRegrouping.current && !regroupRunning) void chapters.refetch();
    wasRegrouping.current = regroupRunning;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regroupRunning]);
  const chapterSeen = useSeen("chapter", botId);
  const summarySeen = useSeen("summary", botId);

  // Ask again while something is being read, and once more when it stops, so the chapters catch up.
  const busy = isBusy(sources.data?.sources);
  const wasBusy = useRef(false);
  useEffect(() => {
    setPoll(busy ? WORKING_POLL_MS : 0);
    if (wasBusy.current && !busy) void chapters.refetch();
    wasBusy.current = busy;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  const list = sources.data?.sources ?? [];
  // FIX-14DEC 7 (P13, UI13): a source held for personal details said "Waiting for your review"
  // with no reason and nothing to press. The review (what was found, Use it / Leave it out) is
  // here, above the book, while one is held.
  const heldIds = list
    .filter(s => !s.shared && sourceState(s) === "review")
    .map(s => s.id)
    .join(",");
  const book = chapters.data;
  const summaryOf = latestSummary(list);
  const summaryKey = summaryOf ? `${summaryOf.id}:${summaryOf.summary?.at ?? ""}` : "";

  if (!book && chapters.isLoading) {
    return (
      <Group testId="knowledge-book" title={BOOK.title}>
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {BOOK.loading}
        </p>
        <ListSkeleton rows={3} />
      </Group>
    );
  }
  if (!book) {
    return (
      <Group testId="knowledge-book" title={BOOK.title}>
        <div className="ally-kb__state" role="alert">
          <p className="ally-error-gap ds-type-caption text-ds-danger">{BOOK.loadFailed}</p>
          <Button variant="secondary" type="button" onClick={chapters.refetch}>
            {BOOK.retry}
          </Button>
        </div>
      </Group>
    );
  }

  const empty = book.chapters.length === 0 && book.unfiled === 0 && list.length === 0;

  return (
    <PhoneContext.Provider value={phone}>
      <Card>
        <section
          className="ally-home__group ally-kb"
          data-look="good-bots"
          data-testid="knowledge-book"
          aria-labelledby="kb-title"
        >
          <div className="ally-kb__head">
            <div className="ally-home__section-title">
              <h3 id="kb-title" className="ally-home__group-title">
                {BOOK.title}
              </h3>
              <HelpToggle label={BOOK.title}>
                <p className="ds-type-body-compact text-ds-muted">{BOOK.help}</p>
              </HelpToggle>
            </div>
            {/* FIX-14DEC 10: while the book is empty its empty state carries the one button. */}
            {editing && !adding && !regroupLocked && !empty && (
              <Button
                variant="primary"
                type="button"
                onClick={() => {
                  setAdded(false);
                  setAdding(true);
                }}
              >
                {BOOK.empty.add}
              </Button>
            )}
          </div>
          <p className="ally-field__hint ally-home__group-hint ds-type-body-compact">
            {BOOK.subtitle}
          </p>

          {phone && (
            <p className="ally-note" data-testid="phone-note">
              {BOOK.phone.readOnly}
            </p>
          )}

          <WorkingIndicator
            sources={list}
            onOpenSources={editing ? () => setView("sources") : undefined}
            regroupLabel={regroupLabel}
          />

          {heldIds && (
            <Review botId={botId} canEdit={canEdit} canManage={canEdit} heldIds={heldIds} />
          )}

          {regroupLocked && !editing && (
            <p className="ally-note" data-testid="regroup-locked-note">
              {REORGANISE.locked}
            </p>
          )}
          {!empty && <Reorganise botId={botId} canEdit={editing} regroup={regroup} />}

          {summaryOf && !summarySeen.seen.has(summaryKey) && (
            <UploadSummary
              botId={botId}
              source={summaryOf}
              onDismiss={() => summarySeen.markSeen(summaryKey)}
            />
          )}

          {adding && (
            <AddSource
              botId={botId}
              onCancel={() => setAdding(false)}
              onDone={() => {
                setAdding(false);
                setAdded(true);
                void sources.refetch();
                void chapters.refetch();
              }}
            />
          )}
          {added && (
            <p
              className="ds-type-body-compact text-ds-muted"
              role="status"
              data-testid="added-note"
            >
              {BOOK.add.added}
            </p>
          )}

          {empty ? (
            <div className="ally-kb__empty" data-testid="book-empty">
              <p>{editing ? BOOK.empty.text : BOOK.empty.readOnlyText}</p>
              {editing && !adding && (
                <Button variant="primary" type="button" onClick={() => setAdding(true)}>
                  {BOOK.empty.add}
                </Button>
              )}
            </div>
          ) : (
            <>
              <SearchPanel
                botId={botId}
                chapters={book.chapters}
                sources={list}
                canEdit={editing}
                onAskCopilot={onAskCopilot}
                onActive={setSearching}
              />
              {!searching && (
                <RetrievalTester
                  botId={botId}
                  chapters={book.chapters}
                  sources={list}
                  canEdit={editing}
                  onAskCopilot={onAskCopilot}
                />
              )}
              {!searching && (
                <>
                  {editing && (
                    <div className="ally-kb__tabs">
                      <TabStrip
                        label={BOOK.tabs.label}
                        variant="pill"
                        idPrefix="kb-tab"
                        value={view}
                        onValueChange={tab => setView(tab as View)}
                        items={(["chapters", "sources"] as const).map(tab => ({
                          value: tab,
                          label: BOOK.tabs[tab],
                          "aria-controls": `kb-panel-${tab}`,
                        }))}
                      />
                    </div>
                  )}
                  {view === "chapters" || !editing ? (
                    <div
                      id="kb-panel-chapters"
                      role={editing ? "tabpanel" : undefined}
                      aria-labelledby={editing ? "kb-tab-chapters" : undefined}
                    >
                      <ChapterTree
                        botId={botId}
                        book={book}
                        canEdit={editing}
                        newIds={newChapterIds(list)}
                        seen={chapterSeen.seen}
                        onSeen={chapterSeen.markSeen}
                        onAskCopilot={onAskCopilot}
                      />
                    </div>
                  ) : (
                    <div id="kb-panel-sources" role="tabpanel" aria-labelledby="kb-tab-sources">
                      <p className="ally-field__hint ds-type-body-compact">{BOOK.sources.hint}</p>
                      {sources.isLoading ? (
                        <ListSkeleton rows={3} />
                      ) : sources.isError ? (
                        <div className="ally-kb__state" role="alert">
                          <p className="ally-error-gap ds-type-caption text-ds-danger">
                            {BOOK.loadFailed}
                          </p>
                          <Button variant="secondary" type="button" onClick={sources.refetch}>
                            {BOOK.retry}
                          </Button>
                        </div>
                      ) : (
                        <SourcesList botId={botId} sources={list} canEdit={editing} />
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </Card>
    </PhoneContext.Provider>
  );
};
