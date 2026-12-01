import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import { useDispatch } from "react-redux";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
  handbookPublicAPI,
  useGetBookChapterQuery,
  useHandbookPrefetch,
} from "@api/handbookPublic";

import { ChapterSkeleton, LoadFailed, NotFound } from "./States";
import { usePageMeta } from "../../blog/usePageMeta";
import { useBookData, useBookUi, useProgress } from "../BookContext";
import { Breadcrumb, Notice, StorageNote } from "../components/Chrome";
import { Feedback } from "../components/Feedback";
import { COPY } from "../copy";
import {
  useInView,
  useIsPhone,
  useScrollDirection,
  useScrollProgress,
  useVisibleDwell,
} from "../hooks/hooks";
import { useJsonLd } from "../hooks/useJsonLd";
import { ChapterBody } from "../markdown/ChapterBody";
import { parseBody } from "../markdown/parseBody";
import { bookHref, minutes, shortDate } from "../model/format";
import { chapterJsonLd } from "../model/jsonLd";
import { isNotAvailable, isTypingTarget, usesOwnArrows } from "../model/keys";
import { readingMinutesForDepth } from "../model/prefs";
import { shouldMarkRead } from "../model/readDetection";
import { sectionOf } from "../model/tree";
import { completedCount } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";
import { type Chapter, isChapter, type RedirectReason } from "../types";

import type { ChromeInfo } from "./ReaderShell";

const C = COPY.chapter;

/**
 * Sign-in only becomes useful when progress syncs across devices (PLAN P5). Until
 * then the nudge would promise something that doesn't happen, so it stays off in
 * production; the fixture build shows it so the design can be reviewed.
 */
const SIGNIN_SYNC_AVAILABLE = false;

type RedirectNoticeState = { reason: RedirectReason; title: string };
type NavState = { redirect?: RedirectNoticeState; notice?: "unavailable" } | null;

export const ChapterView = ({
  path,
  setChrome,
}: {
  path: string;
  setChrome: (c: ChromeInfo) => void;
}) => {
  const { slug } = useBookData();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const q = useGetBookChapterQuery({ slug, path }, { skip: !path });

  // Refresh chip: refetch the open chapter too.
  const { refetch } = q;
  useEffect(() => {
    const on = () => void refetch();
    window.addEventListener("book:refresh", on);
    return () => window.removeEventListener("book:refresh", on);
  }, [refetch]);

  const data = q.currentData;

  // An old URL: settle on the canonical one and say why (PLAN §9.13).
  useEffect(() => {
    if (!isChapter(data) || !data.redirectedFrom) return undefined;
    const { redirectedFrom, ...canonical } = data;
    dispatch(
      handbookPublicAPI.util.upsertQueryData(
        "getBookChapter",
        { slug, path: data.path },
        canonical,
      ) as never,
    );
    navigate(bookHref(slug, data.path), {
      replace: true,
      state: { redirect: { reason: redirectedFrom.reason, title: data.title } } satisfies NavState,
    });
  }, [data, slug, navigate, dispatch]);

  // Hidden by an editor: go to its section with a notice.
  useEffect(() => {
    if (data?.unavailable) {
      navigate(data.parent ? bookHref(slug, data.parent.path) : bookHref(slug), {
        replace: true,
        state: { notice: "unavailable" } satisfies NavState,
      });
    }
  }, [data, slug, navigate]);

  useEffect(() => {
    if (!data || data.unavailable) setChrome({ trail: [], isChapter: false });
  }, [data, setChrome]);

  if (!path) return <NotFound />;
  if (q.isError && !data) {
    const status = (q.error as { status?: number })?.status;
    if (status === 404 && !isNotAvailable(q.error)) return <NotFound />;
    return <LoadFailed onRetry={() => void q.refetch()} />;
  }
  if (!isChapter(data) || data.redirectedFrom) return <ChapterSkeleton />;
  return (
    <ChapterPage key={data.id} chapter={data} setChrome={setChrome} refetching={q.isFetching} />
  );
};

const ChapterPage = ({
  chapter,
  setChrome,
}: {
  chapter: Chapter;
  setChrome: (c: ChromeInfo) => void;
  refetching: boolean;
}) => {
  const { slug, nav, frontDoor } = useBookData();
  const ui = useBookUi();
  const { state, dispatch, storageAvailable } = useBookState();
  const { statusOf, readUnder, isRead } = useProgress();
  const location = useLocation();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const prefetch = useHandbookPrefetch("getBookChapter");
  const navState = location.state as NavState;

  const parsed = useMemo(
    () => parseBody(chapter.bodyMd, chapter.glossary),
    [chapter.bodyMd, chapter.glossary],
  );
  const depthMinutes = useMemo(
    () => ({
      essentials: readingMinutesForDepth(chapter.readingMinutes, parsed.words, "essentials"),
      full: readingMinutesForDepth(chapter.readingMinutes, parsed.words, "full"),
    }),
    [chapter.readingMinutes, parsed.words],
  );
  const shownMinutes = depthMinutes[state.prefs.depth];

  useEffect(() => {
    setChrome({
      trail: chapter.breadcrumb,
      currentId: chapter.id,
      chapterMinutes: depthMinutes,
      isChapter: true,
    });
  }, [chapter, depthMinutes, setChrome]);

  usePageMeta({
    title: `${chapter.title} · ${frontDoor?.title ?? COPY.product}`,
    description: chapter.inShort,
    url: `${window.location.origin}${bookHref(slug, chapter.path)}`,
    type: "article",
    publishedTime: nav?.byId.get(chapter.id)?.firstPublishedAt,
  });
  // Structured data for search engines (Article + breadcrumbs). Only chapters that
  // are open to readers get here: a hidden book answers 404 and shows noindex.
  useJsonLd(
    chapterJsonLd({
      origin: window.location.origin,
      slug,
      siteTitle: frontDoor?.title ?? COPY.product,
      chapter,
      publishedAt: nav?.byId.get(chapter.id)?.firstPublishedAt,
    }),
  );

  // Remember this as the chapter to resume.
  useEffect(() => {
    dispatch({
      type: "visit",
      chapterId: chapter.id,
      path: chapter.path,
      at: new Date().toISOString(),
    });
  }, [chapter.id, chapter.path, dispatch]);

  // Prefetch neighbours so the next chapter opens instantly.
  useEffect(() => {
    if (chapter.next) prefetch({ slug, path: chapter.next.path });
    if (chapter.prev) prefetch({ slug, path: chapter.prev.path });
  }, [chapter.next, chapter.prev, prefetch, slug]);

  // Arrival: focus the title and announce it (unless this is the page's first load,
  // where the skip link should stay the first stop). Restore a half-read position.
  const h1 = useRef<HTMLHeadingElement>(null);
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    const saved = state.progress[chapter.id]?.scroll;
    const restore =
      !isRead(chapter.id) && saved !== undefined && saved > 0.03 && saved < 0.97 && !location.hash;
    if (restore && article.current) {
      const rect = article.current.getBoundingClientRect();
      const top = window.scrollY + rect.top + saved * Math.max(0, rect.height - window.innerHeight);
      window.scrollTo({ top, behavior: "auto" });
    } else if (location.hash) {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
    if (location.key !== "default") h1.current?.focus({ preventScroll: true });
    ui.announce(C.announce(chapter.title));
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id]);

  // Scroll position: saved (throttled) for Resume.
  const progress = useScrollProgress(article, chapter.id);
  const lastSaved = useRef(0);
  useEffect(() => {
    const now = Date.now();
    if (now - lastSaved.current < 1500 && progress < 0.99) return undefined;
    lastSaved.current = now;
    dispatch({ type: "scroll", chapterId: chapter.id, fraction: progress });
  }, [progress, chapter.id, dispatch]);

  // Read = reached the end + minimum dwell (PLAN §9.10).
  const end = useRef<HTMLDivElement>(null);
  const atEnd = useInView(end, chapter.id);
  const [reachedEnd, setReachedEnd] = useState(false);
  useEffect(() => {
    if (atEnd) setReachedEnd(true);
  }, [atEnd]);
  const dwell = useVisibleDwell(chapter.id);
  const read = isRead(chapter.id);
  // Read before and revised meaningfully since: finishing it again counts as seeing the change.
  const status = statusOf(chapter.id);
  const autoMarked = useRef(false);
  useEffect(() => {
    if (autoMarked.current) return undefined;
    if (
      shouldMarkRead({
        reachedEnd,
        dwellMs: dwell,
        readingMinutes: shownMinutes,
        alreadyRead: read && status !== "updated",
      })
    ) {
      autoMarked.current = true;
      dispatch({
        type: "markRead",
        chapterId: chapter.id,
        revision: chapter.revision,
        at: new Date().toISOString(),
      });
    }
  }, [reachedEnd, dwell, shownMinutes, read, status, chapter.id, chapter.revision, dispatch]);
  const [bannerSeen, setBannerSeen] = useState(false);
  const showUpdated = status === "updated" && !bannerSeen;

  // Keys: ←/→ chapters, f focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return undefined;
      if (e.key === "f" && !isTypingTarget(e.target)) {
        e.preventDefault();
        ui.setFocusMode(!ui.focusMode);
        return undefined;
      }
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !usesOwnArrows(e.target)) {
        const target = e.key === "ArrowRight" ? chapter.next : chapter.prev;
        if (!target) return undefined;
        e.preventDefault();
        navigate(bookHref(slug, target.path));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [chapter.next, chapter.prev, navigate, slug, ui]);

  // First time in focus mode: a short hint (3 s, gone at once if focus mode ends).
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (ui.focusMode && !state.seenFocusHint) {
      setHint(true);
      dispatch({ type: "flag", flag: "seenFocusHint" });
    }
    if (!ui.focusMode) setHint(false);
  }, [ui.focusMode, state.seenFocusHint, dispatch]);
  useEffect(() => {
    if (!hint) return undefined;
    const t = window.setTimeout(() => setHint(false), 3000);
    return () => clearTimeout(t);
  }, [hint]);

  const section = nav ? sectionOf(nav, chapter.id) : undefined;
  const sectionChapters = section && nav ? nav.chaptersUnder(section.id) : [];
  const position = sectionChapters.findIndex(c => c.id === chapter.id) + 1;
  const sectionRead = section ? readUnder(section.id) : null;

  const glossaryLink = useCallback(
    (term: string) => {
      const t = term.toLocaleLowerCase();
      const hit = nav?.chapters.find(
        c => c.id !== chapter.id && c.title.toLocaleLowerCase().includes(t),
      );
      return hit ? { href: bookHref(slug, hit.path) } : null;
    },
    [nav, chapter.id, slug],
  );

  // Up next is already the big card; don't list it again under Related.
  const related = chapter.related.filter(r => r.id !== chapter.next?.id);

  const pathIndex = frontDoor?.startPath.findIndex(p => p.id === chapter.id) ?? -1;
  const pathNext = pathIndex >= 0 ? frontDoor?.startPath[pathIndex + 1] : undefined;

  const showNudge =
    (SIGNIN_SYNC_AVAILABLE || import.meta.env.DEV) &&
    storageAvailable &&
    read &&
    completedCount(state) >= 3 &&
    !state.signinNudgeDismissed;

  const minsLeft = Math.max(1, Math.ceil(shownMinutes * (1 - progress)));
  const scrollDir = useScrollDirection();

  return (
    <>
      <div className="book-progress" aria-hidden="true">
        <div className="book-progress__bar" style={{ transform: `scaleX(${progress})` }} />
      </div>
      {hint && (
        <div className="book-toast" role="status">
          {COPY.focusHint}
        </div>
      )}
      <article ref={article} className="book-article" aria-labelledby="book-chapter-title">
        <StorageNote />
        {navState?.redirect && (
          <Notice onDismiss={() => navigate(location.pathname, { replace: true, state: null })}>
            {navState.redirect.reason === "merged" ? (
              <>
                {COPY.states.mergedInto} <strong>{navState.redirect.title}</strong>.
              </>
            ) : navState.redirect.reason === "removed" ? (
              COPY.states.removed
            ) : (
              COPY.states.movedHere
            )}
          </Notice>
        )}
        {showUpdated && (
          <div className="book-updated" role="status">
            <p>
              <strong>{COPY.updatedBanner(shortDate(chapter.lastUpdatedAt))}</strong>
              {chapter.whatChanged ? ` — ${chapter.whatChanged}` : ""}
            </p>
            <button
              type="button"
              className="book-button book-button--quiet"
              onClick={() => {
                setBannerSeen(true);
                dispatch({
                  type: "markRead",
                  chapterId: chapter.id,
                  revision: chapter.revision,
                  at: new Date().toISOString(),
                });
              }}
            >
              {COPY.marks.gotIt}
            </button>
          </div>
        )}

        <header className="book-article__head">
          {isPhone && <Breadcrumb trail={chapter.breadcrumb} className="book-article__crumbs" />}
          <h1 id="book-chapter-title" ref={h1} tabIndex={-1} className="book-article__title">
            {chapter.title}
          </h1>
          <p className="book-meta">
            <span>{C.minRead(shownMinutes)}</span>
            <span aria-hidden="true">·</span>
            <span>{COPY.level[chapter.level]}</span>
            <span aria-hidden="true">·</span>
            <span>{C.updated(shortDate(chapter.lastUpdatedAt))}</span>
            {status === "new" && (
              <>
                <span aria-hidden="true">·</span>
                <span className="book-mark book-mark--new">{COPY.marks.new}</span>
              </>
            )}
          </p>
        </header>

        <section className="book-inshort" aria-labelledby="book-inshort-h">
          <h2 id="book-inshort-h" className="book-inshort__label">
            {C.inShort}
          </h2>
          <p>{chapter.inShort}</p>
        </section>

        <ChapterBody
          parsed={parsed}
          depth={state.prefs.depth}
          readingMinutes={chapter.readingMinutes}
          related={glossaryLink}
        />

        {chapter.takeaways.length > 0 && (
          <section className="book-takeaways" aria-labelledby="book-takeaways-h">
            <h2 id="book-takeaways-h">{C.keyTakeaways}</h2>
            <ul>
              {chapter.takeaways.map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        )}

        <div ref={end} className="book-end-sentinel" aria-hidden="true" />

        <div className="book-complete" data-read={read ? "true" : "false"}>
          {read ? (
            <p className="book-complete__done">
              <Check aria-hidden="true" size={18} />
              <span>
                <strong>{C.complete}</strong>
                {section && sectionRead && (
                  <> · {C.completeWhere(sectionRead.read, sectionRead.total, section.title)}</>
                )}
              </span>
            </p>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="book-textbtn"
            onClick={() =>
              read
                ? dispatch({ type: "markUnread", chapterId: chapter.id })
                : dispatch({
                    type: "markRead",
                    chapterId: chapter.id,
                    revision: chapter.revision,
                    at: new Date().toISOString(),
                  })
            }
          >
            {read ? C.markUnread : C.markRead}
          </button>
        </div>

        {showNudge && (
          <Notice
            tone="quiet"
            onDismiss={() => dispatch({ type: "flag", flag: "signinNudgeDismissed" })}
          >
            {COPY.signinNudge} <Link to="/login">{COPY.signinAction}</Link> {COPY.signinNudgeTail}
          </Notice>
        )}

        <nav className="book-next" aria-label={C.upNext}>
          {chapter.next ? (
            <Link className="book-upnext" to={bookHref(slug, chapter.next.path)}>
              <span className="book-upnext__eyebrow">{C.upNext}</span>
              <span className="book-upnext__title">{chapter.next.title}</span>
              <span className="book-upnext__meta">
                {nav?.byId.get(chapter.next.id)?.readingMinutes !== undefined &&
                  C.minutes(minutes(nav.byId.get(chapter.next.id)!.readingMinutes!))}
              </span>
              <ArrowRight className="book-upnext__arrow" aria-hidden="true" size={22} />
            </Link>
          ) : (
            <div className="book-upnext book-upnext--end">
              <span className="book-upnext__title">{C.endOfHandbook}</span>
              <Link to={bookHref(slug)}>{C.backToFront}</Link>
            </div>
          )}
          {pathIndex >= 0 && frontDoor && (
            <p className="book-pathline">
              {C.pathStep(pathIndex + 1, frontDoor.startPath.length)}
              {pathNext && pathNext.id !== chapter.next?.id && (
                <>
                  {" · "}
                  {C.pathNext}: <Link to={bookHref(slug, pathNext.path)}>{pathNext.title}</Link>
                </>
              )}
            </p>
          )}
          {related.length > 0 && (
            <div className="book-related">
              <h2 className="book-related__heading">{C.related}</h2>
              <ul>
                {related.map(r => (
                  <li key={r.id}>
                    <Link to={bookHref(slug, r.path)}>{r.title}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </nav>

        <footer className="book-article__foot">
          <Feedback
            key={chapter.id}
            slug={slug}
            chapterId={chapter.id}
            revision={chapter.revision}
          />
          <p className="book-byline">
            <span className="book-ai-mark">
              <Sparkles aria-hidden="true" size={14} />
              {C.writtenBy}
            </span>
            <span aria-hidden="true">·</span>
            <span>{C.updated(shortDate(chapter.lastUpdatedAt))}</span>
            <span aria-hidden="true">·</span>
            <Link to={bookHref(slug, "about")}>{C.aboutLink}</Link>
          </p>
        </footer>
      </article>

      {!ui.isWide && (
        <nav
          className="book-bottombar"
          data-tucked={scrollDir === "down" && progress < 0.98 ? "true" : "false"}
          aria-label={COPY.chapterNav}
        >
          {chapter.prev ? (
            <Link
              className="book-bottombar__btn"
              to={bookHref(slug, chapter.prev.path)}
              aria-label={`${COPY.previous}: ${chapter.prev.title}`}
            >
              <ArrowLeft aria-hidden="true" size={18} />
              <span>{COPY.previous}</span>
            </Link>
          ) : (
            <span className="book-bottombar__btn" aria-hidden="true" />
          )}
          <span className="book-bottombar__pos">
            {position > 0 && COPY.positionInSection(position, sectionChapters.length)}
            {position > 0 && " · "}
            {COPY.frontDoor.minLeft(minsLeft)}
          </span>
          {chapter.next ? (
            <Link
              className="book-bottombar__btn book-bottombar__btn--next"
              to={bookHref(slug, chapter.next.path)}
              aria-label={`${COPY.next}: ${chapter.next.title}`}
            >
              <span>{COPY.next}</span>
              <ArrowRight aria-hidden="true" size={18} />
            </Link>
          ) : (
            <span className="book-bottombar__btn" aria-hidden="true" />
          )}
        </nav>
      )}
    </>
  );
};
