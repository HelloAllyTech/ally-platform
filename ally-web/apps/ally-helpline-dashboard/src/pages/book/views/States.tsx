import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { useBookData } from "../BookContext";
import { COPY } from "../copy";
import { bookHref } from "../model/format";

/** First paint / chapter switch: the shape of a chapter, never a spinner (PLAN §9.13). */
export const ChapterSkeleton = () => (
  <div className="book-article book-article--skeleton" aria-busy="true">
    <span className="book-visually-hidden" role="status">
      {COPY.states.loading}
    </span>
    <div className="book-skeleton book-skeleton--title" />
    <div className="book-skeleton book-skeleton--meta" />
    <div className="book-skeleton book-skeleton--card" />
    {[92, 100, 96, 88, 60, 0, 100, 94, 97, 70].map((w, i) =>
      w ? (
        <div key={i} className="book-skeleton book-skeleton--line" style={{ width: `${w}%` }} />
      ) : (
        <div key={i} className="book-skeleton-gap" />
      ),
    )}
  </div>
);

/** Network failure: calm, specific, one action. */
export const LoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <div className="book-article book-state" role="alert">
    <h1 className="book-state__title" tabIndex={-1}>
      {COPY.states.loadFailedTitle}
    </h1>
    <p>{COPY.states.loadFailedBody}</p>
    <Button onClick={onRetry}>{COPY.states.retry}</Button>
  </div>
);

/** An unknown path: offer search and the sections, never a dead end. */
export const NotFound = () => {
  const { slug, nav } = useBookData();
  return (
    <div className="book-article book-state">
      <h1 className="book-state__title">{COPY.states.notFoundTitle}</h1>
      <p>{COPY.states.notFoundBody}</p>
      <ul className="book-state__links">
        {(nav?.roots ?? []).map(s => (
          <li key={s.id}>
            <Link to={bookHref(slug, s.path)}>{s.title}</Link>
          </li>
        ))}
        <li>
          <Link to={bookHref(slug)}>{COPY.chapter.backToFront}</Link>
        </li>
      </ul>
    </div>
  );
};
