import { useEffect, useRef, useState } from "react";

import { ArrowRight, Check, Play } from "lucide-react";
import { Link } from "react-router-dom";

import { LoadFailed } from "./States";
import { usePageMeta } from "../../blog/usePageMeta";
import { BOOK_EVENTS, BOOK_PROPS, useBookTrack } from "../analytics/bookAnalytics";
import { useBookData, useBookUi, useProgress } from "../BookContext";
import { AaControl, StorageNote, UpdateChip } from "../components/Chrome";
import { ProgressRing } from "../components/Marks";
import {
  Highlight,
  MentionedIn,
  NoResults,
  SearchInput,
  SearchStatus,
  useBookSearch,
  useResultKeys,
} from "../components/Search";
import { COPY } from "../copy";
import { bookHref, minutes, shortDate } from "../model/format";
import { bookmarksOf, notesOf } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

import type { FrontDoor } from "../types";

const F = COPY.frontDoor;

/**
 * The front door at /book/:slug (PLAN §9.2). Not a chapter and not an empty
 * reader: it answers "what is this, is it for me, where do I start?". Exactly one
 * dominant action per visitor — Start here for a first visit, Continue for a
 * returning reader. No modal, no tour, no sign-in prompt.
 */
export const FrontDoorView = ({
  frontQuery,
}: {
  frontQuery: { data?: FrontDoor; isLoading: boolean; isError: boolean; refetch: () => unknown };
}) => {
  const { slug, nav } = useBookData();
  const ui = useBookUi();
  const { state } = useBookState();
  const { readUnder, isRead } = useProgress();
  const front = frontQuery.data;

  usePageMeta({
    title: front?.title ?? COPY.product,
    description: front?.tagline,
    url: `${window.location.origin}${bookHref(slug)}`,
    type: "website",
  });

  const [query, setQuery] = useState("");
  const search = useBookSearch(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const keys = useResultKeys(resultsRef, inputRef, () => setQuery(""));

  // Returning reader: the last chapter, or — if they finished it — the next unread one.
  const last = state.last && nav?.byId.get(state.last.chapterId);
  let resume: { id: string; title: string; path: string; minsLeft: number; next: boolean } | null =
    null;
  if (last && nav) {
    if (!isRead(last.id)) {
      const scroll = state.progress[last.id]?.scroll ?? 0;
      resume = {
        id: last.id,
        title: last.title,
        path: last.path,
        minsLeft: minutes((last.readingMinutes ?? 1) * (1 - scroll)),
        next: false,
      };
    } else {
      const after = nav.chapters
        .slice(nav.chapters.findIndex(c => c.id === last.id) + 1)
        .find(c => !isRead(c.id));
      if (after)
        resume = {
          id: after.id,
          title: after.title,
          path: after.path,
          minsLeft: minutes(after.readingMinutes ?? 1),
          next: true,
        };
    }
  }

  const path = front?.startPath ?? [];
  const pathRead = path.filter(p => isRead(p.id)).length;
  const pathNext = path.find(p => !isRead(p.id));
  const pathMinutes = path.reduce((s, p) => s + p.readingMinutes, 0);
  const returning = !!resume || Object.keys(state.progress).length > 0;

  // Once per visit, when there is a front door to see.
  const track = useBookTrack();
  const viewed = useRef(false);
  const loaded = !!front;
  useEffect(() => {
    if (!loaded || viewed.current) return;
    viewed.current = true;
    track(BOOK_EVENTS.BOOK_FRONT_DOOR_VIEWED, { [BOOK_PROPS.BOOK_RETURNING]: returning });
  }, [loaded, returning, track]);

  return (
    <div className="book-front">
      <header className="book-front__bar">
        <Link to={bookHref(slug)} className="book-wordmark" aria-current="page">
          {COPY.product}
        </Link>
        <div className="book-front__search" ref={resultsRef} onKeyDown={keys.onListKeyDown}>
          <SearchInput
            ref={inputRef}
            value={query}
            onChange={setQuery}
            onKeyDown={keys.onInputKeyDown}
            resultsId={search.active ? "book-front-results" : undefined}
            focusRequest={ui.searchFocusRequest}
          />
          <SearchStatus search={search} />
          {search.active && (
            <div id="book-front-results" className="book-front__results">
              {search.titles.matches.length > 0 && (
                <section className="book-results" aria-label={COPY.search.titles}>
                  <h3 className="book-results__heading">{COPY.search.titles}</h3>
                  <ul className="book-results__list">
                    {search.titles.matches.slice(0, 8).map(c => (
                      <li key={c.id}>
                        <Link
                          className="book-result"
                          to={bookHref(slug, c.path)}
                          data-search-item
                          onClick={() =>
                            track(BOOK_EVENTS.BOOK_SEARCH_RESULT_CLICKED, {
                              [BOOK_PROPS.BOOK_RESULT_KIND]: "title",
                              [BOOK_PROPS.BOOK_POSITION]:
                                search.titles.matches.findIndex(m => m.id === c.id) + 1,
                            })
                          }
                        >
                          <span className="book-result__title">
                            <Highlight text={c.title} query={query} />
                          </span>
                          <span className="book-result__crumb">
                            {nav
                              ?.ancestors(c.id)
                              .map(a => a.title)
                              .join(" › ")}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <MentionedIn
                hits={search.mentioned}
                pending={search.pending}
                failed={search.failed}
              />
              {search.empty && <NoResults term={query} />}
            </div>
          )}
        </div>
        <div className="book-front__tools">
          <UpdateChip />
          {bookmarksOf(state).length > 0 && (
            <Link className="book-textbtn" to={bookHref(slug, "saved")}>
              {COPY.save.savedLink}
            </Link>
          )}
          {notesOf(state).length > 0 && (
            <Link className="book-textbtn" to={bookHref(slug, "notes")}>
              {COPY.save.myNotesLink}
            </Link>
          )}
          <AaControl />
        </div>
      </header>

      <main id="book-main" className="book-front__main" tabIndex={-1}>
        <StorageNote />
        {frontQuery.isError && !front ? (
          <LoadFailed onRetry={() => void frontQuery.refetch()} />
        ) : !front ? (
          <FrontSkeleton />
        ) : (
          <>
            <section className="book-hero" aria-labelledby="book-title">
              <h1 id="book-title" className="book-hero__title">
                {front.title}
              </h1>
              <p className="book-hero__tagline">{front.tagline}</p>
              <p className="book-hero__audience">{F.audience}</p>
            </section>

            <div className="book-doors" data-returning={resume ? "true" : "false"}>
              {resume && (
                <Link
                  to={bookHref(slug, resume.path)}
                  className="book-door book-door--primary"
                  onClick={() =>
                    track(BOOK_EVENTS.BOOK_CONTINUE_CLICKED, {
                      [BOOK_PROPS.BOOK_METHOD]: resume.next ? "next" : "resume",
                    })
                  }
                >
                  <span className="book-door__eyebrow">
                    <Play aria-hidden="true" size={14} />
                    {resume.next ? COPY.chapter.upNext : F.continueEyebrow}
                  </span>
                  <span className="book-door__title">{resume.title}</span>
                  <span className="book-door__meta">
                    {nav
                      ?.ancestors(resume.id)
                      .map(a => a.title)
                      .join(" › ")}
                    {" · "}
                    {resume.next
                      ? COPY.chapter.minutes(resume.minsLeft)
                      : F.minLeft(resume.minsLeft)}
                  </span>
                  <span className="book-door__action book-button">
                    {F.continueAction}
                    <ArrowRight aria-hidden="true" size={18} />
                  </span>
                </Link>
              )}
              {path.length > 0 && (
                <section
                  className={`book-door ${resume ? "book-door--secondary" : "book-door--primary"}`}
                  aria-labelledby="book-start-title"
                >
                  <span className="book-door__eyebrow">{F.startEyebrow}</span>
                  <h2 id="book-start-title" className="book-door__title">
                    {F.startTitle}
                  </h2>
                  <span className="book-door__meta">
                    {F.startMeta(path.length, pathMinutes)}
                    {pathRead > 0 && ` · ${F.sectionProgress(pathRead, path.length)}`}
                  </span>
                  <ol className="book-door__path">
                    {path.map(p => (
                      <li key={p.id} data-read={isRead(p.id) ? "true" : "false"}>
                        {isRead(p.id) ? (
                          <Check
                            aria-label={COPY.marks.read}
                            size={14}
                            className="book-door__tick"
                          />
                        ) : (
                          <span className="book-door__num" aria-hidden="true" />
                        )}
                        <Link to={bookHref(slug, p.path)}>{p.title}</Link>
                      </li>
                    ))}
                  </ol>
                  {pathNext ? (
                    <Link
                      to={bookHref(slug, pathNext.path)}
                      className={resume ? "book-button book-button--quiet" : "book-button"}
                      onClick={() =>
                        track(BOOK_EVENTS.BOOK_START_PATH_CLICKED, {
                          [BOOK_PROPS.BOOK_POSITION]: pathRead + 1,
                        })
                      }
                    >
                      {pathRead > 0 ? F.startContinueAction : F.startAction}
                      <ArrowRight aria-hidden="true" size={18} />
                    </Link>
                  ) : (
                    <p className="book-door__done">{F.startDone}</p>
                  )}
                </section>
              )}
            </div>

            <section className="book-topics" aria-labelledby="book-topics-h">
              <h2 id="book-topics-h" className="book-front__h2">
                {F.browseHeading}
              </h2>
              <ul className="book-topics__grid">
                {front.sections.map(s => {
                  const p = nav ? readUnder(s.id) : { read: 0, total: s.chapterCount };
                  return (
                    <li key={s.id}>
                      <Link to={bookHref(slug, s.path)} className="book-topic">
                        <span className="book-topic__title">{s.title}</span>
                        <span className="book-topic__meta">
                          {returning && p.total > 0 ? (
                            <>
                              <ProgressRing value={p.read} total={p.total} />
                              {F.sectionProgress(p.read, p.total)}
                            </>
                          ) : (
                            F.sectionCount(s.chapterCount)
                          )}
                        </span>
                        {nav && (
                          <span className="book-topic__subs">
                            {nav.byId
                              .get(s.id)
                              ?.children.map(c => c.title)
                              .join(" · ")}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            {front.whatsNew.length > 0 && (
              <section className="book-whatsnew" aria-labelledby="book-new-h">
                <div className="book-whatsnew__head">
                  <h2 id="book-new-h" className="book-front__h2">
                    {F.whatsNewHeading}
                  </h2>
                  <span className="book-whatsnew__date">
                    {F.updatedOn(shortDate(front.publishedAt))}
                  </span>
                </div>
                <ul className="book-whatsnew__list">
                  {front.whatsNew.map(w => (
                    <li key={w.chapterId}>
                      <span
                        className={`book-mark book-mark--${w.kind === "new" ? "new" : "updated-pill"}`}
                      >
                        {w.kind === "new" ? COPY.marks.new : COPY.marks.updated}
                      </span>
                      <span className="book-whatsnew__body">
                        <Link to={bookHref(slug, w.path)}>{w.title}</Link>
                        {w.whatChanged && (
                          <span className="book-whatsnew__what"> — {w.whatChanged}</span>
                        )}
                      </span>
                      <span className="book-whatsnew__at">{shortDate(w.at)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <footer className="book-front__foot">
              <Link to={bookHref(slug, "about")} className="book-textbtn">
                {F.about} <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <span className="book-ai-mark">{COPY.chapter.writtenBy}</span>
            </footer>
          </>
        )}
      </main>
    </div>
  );
};

const FrontSkeleton = () => (
  <div aria-busy="true" className="book-front__skeleton">
    <span className="book-visually-hidden" role="status">
      {COPY.states.loading}
    </span>
    <div className="book-skeleton book-skeleton--hero" />
    <div className="book-skeleton book-skeleton--meta" />
    <div className="book-doors">
      <div className="book-skeleton book-skeleton--door" />
    </div>
    <div className="book-topics__grid">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="book-skeleton book-skeleton--topic" />
      ))}
    </div>
  </div>
);
