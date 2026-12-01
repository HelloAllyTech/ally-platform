import {
  forwardRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
} from "react";

import { skipToken } from "@reduxjs/toolkit/query";
import { Search as SearchIcon, X } from "lucide-react";
import { Link } from "react-router-dom";

import { useSearchBookQuery } from "@api/handbookPublic";

import { BOOK_EVENTS, BOOK_PROPS, useBookTrack } from "../analytics/bookAnalytics";
import { useBookData } from "../BookContext";
import { COPY } from "../copy";
import { useDebouncedValue } from "../hooks/hooks";
import { Snippet } from "../markdown/snippet";
import { bookHref } from "../model/format";
import { filterByTitle, highlightParts, type NavNode } from "../model/tree";

const SQ = COPY.search;
export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_MIN_CHARS = 2;

/**
 * Both halves of Handbook search (PLAN §9.9): an instant title filter over the
 * tree that's already loaded, and full-text "Mentioned in" results from the
 * server, debounced. Chapters already matched by title aren't repeated below.
 */
export const useBookSearch = (query: string) => {
  const { slug, nav } = useBookData();
  const trimmed = query.trim();
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const titles = useMemo(
    () =>
      nav && trimmed
        ? filterByTitle(nav, trimmed)
        : { matches: [] as NavNode[], visible: new Set<string>() },
    [nav, trimmed],
  );
  const server = useSearchBookQuery(
    debounced.length >= SEARCH_MIN_CHARS ? { slug, q: debounced } : skipToken,
  );
  const titleIds = new Set(titles.matches.map(m => m.id));
  const mentioned = (server.currentData?.results ?? []).filter(h => !titleIds.has(h.id));
  const pending =
    trimmed.length >= SEARCH_MIN_CHARS && (debounced !== trimmed || server.isFetching);
  const done =
    !pending && (trimmed.length < SEARCH_MIN_CHARS || !!server.currentData || server.isError);

  // One event per search that has settled, with how many results it found — never the
  // words that were searched for (they can describe what someone is going through).
  const track = useBookTrack();
  const reported = useRef("");
  const total = titles.matches.length + mentioned.length;
  useEffect(() => {
    if (!done || trimmed.length < SEARCH_MIN_CHARS || server.isError) return;
    if (reported.current === trimmed) return;
    reported.current = trimmed;
    track(BOOK_EVENTS.BOOK_SEARCH_SUBMITTED, { [BOOK_PROPS.RESULT_COUNT]: total });
  }, [done, trimmed, total, server.isError, track]);
  useEffect(() => {
    if (trimmed.length < SEARCH_MIN_CHARS) reported.current = "";
  }, [trimmed]);
  return {
    active: trimmed.length > 0,
    titles,
    mentioned,
    pending,
    failed: server.isError,
    empty: done && titles.matches.length === 0 && mentioned.length === 0,
    total: titles.matches.length + mentioned.length,
  };
};

export const Highlight = ({ text, query }: { text: string; query: string }) => (
  <>
    {highlightParts(text, query).map((p, i) =>
      p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>,
    )}
  </>
);

/**
 * Arrow keys between the search box and its results: ↓ from the box enters the
 * list, ↑/↓ move, Esc clears and returns to the box.
 */
export const useResultKeys = (
  container: RefObject<HTMLElement | null>,
  input: RefObject<HTMLInputElement | null>,
  onClear: () => void,
) => {
  const items = () =>
    Array.from(container.current?.querySelectorAll<HTMLElement>("[data-search-item]") ?? []);
  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      const first = items()[0];
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === "Escape" && input.current?.value) {
      e.preventDefault();
      e.stopPropagation();
      onClear();
    }
  };
  const onListKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = i + (e.key === "ArrowDown" ? 1 : -1);
      if (next < 0) input.current?.focus();
      else list[Math.min(next, list.length - 1)]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClear();
      input.current?.focus();
    }
  };
  return { onInputKeyDown, onListKeyDown };
};

export const SearchInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (v: string) => void;
    onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
    resultsId?: string;
    focusRequest?: number;
    size?: "default" | "large";
  }
>(({ value, onChange, onKeyDown, resultsId, focusRequest, size = "default" }, ref) => {
  const local = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (focusRequest) local.current?.focus();
  }, [focusRequest]);
  return (
    <div className="book-search" data-size={size}>
      <SearchIcon className="book-search__icon" aria-hidden="true" size={18} />
      <input
        ref={el => {
          local.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        className="book-search__input"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={SQ.label}
        aria-controls={resultsId}
        aria-keyshortcuts="/"
        placeholder={SQ.placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {value ? (
        <button
          type="button"
          className="book-search__clear"
          aria-label={SQ.clear}
          onClick={() => {
            onChange("");
            local.current?.focus();
          }}
        >
          <X aria-hidden="true" size={16} />
        </button>
      ) : (
        <kbd className="book-search__kbd" aria-hidden="true">
          {SQ.shortcut}
        </kbd>
      )}
    </div>
  );
});
SearchInput.displayName = "SearchInput";

/** "Mentioned in" — server full-text hits with a one-line snippet and breadcrumb. */
export const MentionedIn = ({
  hits,
  pending,
  failed,
  onNavigate,
}: {
  hits: ReturnType<typeof useBookSearch>["mentioned"];
  pending: boolean;
  failed: boolean;
  onNavigate?: () => void;
}) => {
  const { slug } = useBookData();
  const track = useBookTrack();
  if (failed) return <p className="book-search-note">{SQ.failed}</p>;
  if (hits.length === 0 && !pending) return null;
  return (
    <section className="book-results" aria-label={SQ.mentionedIn}>
      <h3 className="book-results__heading">{SQ.mentionedIn}</h3>
      {pending && hits.length === 0 ? (
        <p className="book-search-note">{SQ.searching}</p>
      ) : (
        <ul className="book-results__list">
          {hits.map((h, i) => (
            <li key={h.id}>
              <Link
                className="book-result"
                to={bookHref(slug, h.path)}
                data-search-item
                onClick={() => {
                  track(BOOK_EVENTS.BOOK_SEARCH_RESULT_CLICKED, {
                    [BOOK_PROPS.BOOK_RESULT_KIND]: "mention",
                    [BOOK_PROPS.BOOK_POSITION]: i + 1,
                  });
                  onNavigate?.();
                }}
              >
                <span className="book-result__title">{h.title}</span>
                <span className="book-result__crumb">{h.breadcrumb.join(" › ")}</span>
                <span className="book-result__snippet">
                  <Snippet html={h.snippet} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/** Never a dead end: the section list is always offered. */
export const NoResults = ({ term, onNavigate }: { term: string; onNavigate?: () => void }) => {
  const { slug, nav } = useBookData();
  return (
    <div className="book-noresults" role="status">
      <p className="book-noresults__title">{SQ.none(term.trim())}</p>
      <p className="book-noresults__hint">{SQ.noneHint}</p>
      <ul className="book-noresults__list">
        {(nav?.roots ?? []).map(s => (
          <li key={s.id}>
            <Link to={bookHref(slug, s.path)} data-search-item onClick={onNavigate}>
              {s.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Live count for screen readers, announced as results settle. */
export const SearchStatus = ({
  search,
}: {
  search: ReturnType<typeof useBookSearch>;
}): ReactNode => (
  <p className="book-visually-hidden" role="status" aria-live="polite">
    {search.active && !search.pending ? SQ.count(search.total) : ""}
  </p>
);
