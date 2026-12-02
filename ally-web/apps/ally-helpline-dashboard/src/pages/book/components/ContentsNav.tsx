import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { Bookmark, ChevronRight, CornerDownRight, Info } from "lucide-react";
import { Link } from "react-router-dom";

import { MarksLegend, ProgressRing, StatusMark } from "./Marks";
import {
  Highlight,
  MentionedIn,
  NoResults,
  SearchInput,
  SearchStatus,
  useBookSearch,
  useResultKeys,
} from "./Search";
import { BOOK_EVENTS, BOOK_PROPS, useBookTrack } from "../analytics/bookAnalytics";
import { useBookData, useBookUi, useProgress } from "../BookContext";
import { COPY } from "../copy";
import { bookHref } from "../model/format";
import { bookmarksOf } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

import type { NavNode } from "../model/tree";

/**
 * Contents (PLAN §9.4): nested disclosure lists — a button with aria-expanded per
 * section and subsection, links for chapters, aria-current on the open one. Not
 * an ARIA tree: simpler and better supported by screen readers. Arrow keys still
 * move through the visible rows (↑/↓), open (→) and close (←).
 *
 * Opens with only the current branch expanded, so a large book never shows as a
 * wall of rows. Typing in the search box filters the rows by title (matches
 * highlighted, their parents opened) with full-text "Mentioned in" hits below.
 */
export const ContentsNav = ({
  currentId,
  branchId,
  onNavigate,
}: {
  currentId?: string;
  /** A section/subsection page is open: show its own branch expanded. */
  branchId?: string;
  onNavigate?: () => void;
}) => {
  const { slug, nav } = useBookData();
  const ui = useBookUi();
  const { state, dispatch } = useBookState();
  const { statusOf, readUnder } = useProgress();
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const track = useBookTrack();
  const saved = useMemo(() => new Set(bookmarksOf(state)), [state]);
  const search = useBookSearch(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const keys = useResultKeys(listRef, inputRef, () => setQuery(""));

  const currentBranch = useMemo(() => {
    if (!nav) return [];
    if (currentId) return nav.ancestors(currentId).map(n => n.id);
    if (branchId) return [...nav.ancestors(branchId).map(n => n.id), branchId];
    return [];
  }, [nav, currentId, branchId]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(currentBranch));
  // Navigating somewhere new opens its branch; it never closes what the reader opened.
  useEffect(() => {
    if (currentBranch.length) setExpanded(prev => new Set([...prev, ...currentBranch]));
  }, [currentBranch]);

  // Bring the current chapter into view inside the pane, once per chapter.
  useEffect(() => {
    if (!currentId) return;
    const row = listRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    row?.scrollIntoView?.({ block: "nearest" });
  }, [currentId, nav]);

  if (!nav) return null;

  const filtering = search.active;
  const isOpen = (id: string) => (filtering ? search.titles.visible.has(id) : expanded.has(id));
  const toggle = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allBranches = [...nav.byId.values()].filter(n => n.type !== "chapter").map(n => n.id);

  const onTreeKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (filtering) {
      keys.onListKeyDown(e);
      return;
    }
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-nav-row]") ?? []);
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const row = rows[i];
    const id = row.dataset.navRow!;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else if (e.key === "ArrowRight" && row.getAttribute("aria-expanded") === "false") {
      e.preventDefault();
      toggle(id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (row.getAttribute("aria-expanded") === "true") toggle(id);
      else {
        const parent = nav.byId.get(id)?.parentId;
        rows.find(r => r.dataset.navRow === parent)?.focus();
      }
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      rows[e.key === "Home" ? 0 : rows.length - 1]?.focus();
    }
  };

  const renderNode = (node: NavNode, depth: number) => {
    if (filtering && !search.titles.visible.has(node.id)) return null;
    if (node.type === "chapter") {
      const status = statusOf(node.id);
      const current = node.id === currentId;
      return (
        <li key={node.id} className="book-nav__item">
          <Link
            to={bookHref(slug, node.path)}
            className="book-nav__chapter"
            data-nav-row={node.id}
            data-search-item={filtering ? "" : undefined}
            data-status={status}
            aria-current={current ? "page" : undefined}
            onClick={() => {
              if (filtering)
                track(BOOK_EVENTS.BOOK_SEARCH_RESULT_CLICKED, {
                  [BOOK_PROPS.BOOK_RESULT_KIND]: "title",
                  [BOOK_PROPS.BOOK_POSITION]:
                    search.titles.matches.findIndex(m => m.id === node.id) + 1,
                });
              onNavigate?.();
            }}
          >
            <span className="book-nav__title">
              {filtering ? <Highlight text={node.title} query={query} /> : node.title}
            </span>
            {saved.has(node.id) && (
              <span className="book-nav__saved">
                <Bookmark aria-hidden="true" size={14} fill="currentColor" />
                <span className="book-visually-hidden">{COPY.save.savedMark}</span>
              </span>
            )}
            <StatusMark status={status} />
          </Link>
        </li>
      );
    }
    const open = isOpen(node.id);
    const { read, total } = readUnder(node.id);
    const panelId = `book-nav-${node.id}`;
    return (
      <li key={node.id} className="book-nav__item" data-depth={depth}>
        <button
          type="button"
          className={`book-nav__branch book-nav__branch--${node.type}`}
          aria-expanded={open}
          aria-controls={panelId}
          data-nav-row={node.id}
          onClick={() => toggle(node.id)}
          disabled={filtering}
        >
          <ChevronRight className="book-nav__chevron" aria-hidden="true" size={16} />
          <span className="book-nav__title">
            {filtering ? <Highlight text={node.title} query={query} /> : node.title}
          </span>
          {node.type === "section" ? (
            <span className="book-nav__progress">
              <ProgressRing value={read} total={total} />
              <span>
                {read}/{total}
                <span className="book-visually-hidden"> {COPY.marks.read.toLowerCase()}</span>
              </span>
            </span>
          ) : (
            <span className="book-nav__count">
              {read}/{total}
            </span>
          )}
        </button>
        <ul id={panelId} className="book-nav__list" hidden={!open}>
          {node.children.map(c => renderNode(c, depth + 1))}
        </ul>
      </li>
    );
  };

  const last =
    state.last && state.last.chapterId !== currentId && nav.byId.get(state.last.chapterId);

  return (
    <div className="book-nav">
      <div className="book-nav__search">
        <SearchInput
          ref={inputRef}
          value={query}
          onChange={setQuery}
          onKeyDown={keys.onInputKeyDown}
          resultsId="book-nav-results"
          focusRequest={ui.searchFocusRequest}
        />
        <SearchStatus search={search} />
      </div>

      {!filtering && (
        <div className="book-nav__chips">
          <button
            type="button"
            className="book-chip"
            aria-pressed={savedOnly}
            title={COPY.save.chipHelp}
            onClick={() => setSavedOnly(v => !v)}
          >
            <Bookmark aria-hidden="true" size={14} fill={savedOnly ? "currentColor" : "none"} />
            <span>{saved.size > 0 ? COPY.save.chipCount(saved.size) : COPY.save.chip}</span>
          </button>
        </div>
      )}

      {!filtering && last && !savedOnly && (
        <Link className="book-nav__resume" to={bookHref(slug, last.path)} onClick={onNavigate}>
          <CornerDownRight aria-hidden="true" size={16} />
          <span>
            <span className="book-nav__resume-label">{COPY.resumeReading}</span>
            <span className="book-nav__resume-title">{last.title}</span>
          </span>
        </Link>
      )}

      {!filtering && !savedOnly && (
        <div className="book-nav__tools">
          <button
            type="button"
            className="book-textbtn book-textbtn--small"
            onClick={() => setExpanded(new Set(allBranches))}
          >
            {COPY.expandAll}
          </button>
          <button
            type="button"
            className="book-textbtn book-textbtn--small"
            onClick={() => setExpanded(new Set())}
          >
            {COPY.collapseAll}
          </button>
        </div>
      )}

      {!filtering && savedOnly && (
        <div className="book-nav__saved-list">
          {nav.chapters.filter(c => saved.has(c.id)).length === 0 ? (
            <p className="book-nav__saved-empty">{COPY.save.chipEmpty}</p>
          ) : (
            <ul className="book-nav__list book-nav__list--root">
              {nav.chapters
                .filter(c => saved.has(c.id))
                .map(c => (
                  <li key={c.id} className="book-nav__item">
                    <Link
                      to={bookHref(slug, c.path)}
                      className="book-nav__chapter"
                      data-status={statusOf(c.id)}
                      aria-current={c.id === currentId ? "page" : undefined}
                      onClick={onNavigate}
                    >
                      <span className="book-nav__title">{c.title}</span>
                      <StatusMark status={statusOf(c.id)} />
                    </Link>
                  </li>
                ))}
            </ul>
          )}
          <Link
            className="book-textbtn book-textbtn--small"
            to={bookHref(slug, "saved")}
            onClick={onNavigate}
          >
            {COPY.save.chipSeeAll}
          </Link>
        </div>
      )}

      <div
        id="book-nav-results"
        ref={listRef}
        onKeyDown={onTreeKeyDown}
        hidden={!filtering && savedOnly}
      >
        {filtering && search.titles.matches.length > 0 && (
          <h3 className="book-results__heading">{COPY.search.titles}</h3>
        )}
        <ul className="book-nav__list book-nav__list--root">
          {nav.roots.map(r => renderNode(r, 0))}
        </ul>
        {filtering && (
          <MentionedIn
            hits={search.mentioned}
            pending={search.pending}
            failed={search.failed}
            onNavigate={onNavigate}
          />
        )}
        {filtering && search.empty && <NoResults term={query} onNavigate={onNavigate} />}
      </div>

      <div className="book-nav__foot">
        {ui.legendOpen ? (
          <MarksLegend
            onClose={() => {
              ui.setLegendOpen(false);
              dispatch({ type: "flag", flag: "seenLegend" });
            }}
          />
        ) : (
          !state.seenLegend && (
            <button
              type="button"
              className="book-textbtn book-textbtn--small"
              onClick={() => ui.setLegendOpen(true)}
            >
              <Info aria-hidden="true" size={16} />
              {COPY.marks.legendLink}
            </button>
          )
        )}
        <Link
          className="book-textbtn book-textbtn--small"
          to={bookHref(slug, "notes")}
          onClick={onNavigate}
        >
          {COPY.save.myNotesLink}
        </Link>
        <Link
          className="book-textbtn book-textbtn--small"
          to={bookHref(slug, "about")}
          onClick={onNavigate}
        >
          {COPY.frontDoor.about}
        </Link>
      </div>
    </div>
  );
};
