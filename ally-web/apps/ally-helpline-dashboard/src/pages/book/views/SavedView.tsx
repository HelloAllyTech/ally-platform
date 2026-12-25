import { Bookmark } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { PersonalPage } from "./PersonalPage";
import { useBookData, useBookUi, useProgress } from "../BookContext";
import { StatusMark } from "../components/Marks";
import { COPY } from "../copy";
import { bookHref, minutes } from "../model/format";
import { sectionOf } from "../model/tree";
import { bookmarksOf } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

const S = COPY.save;

/**
 * Saved (PLAN §9.4): the chapters a reader has saved, in reading order, grouped by
 * the section they belong to. A saved chapter that is no longer in the handbook
 * (merged, removed, hidden) is left out of the list but stays in the saved set, so
 * it is back if the chapter returns.
 */
export const SavedView = () => {
  const { slug, nav } = useBookData();
  const ui = useBookUi();
  const { state, dispatch } = useBookState();
  const { statusOf } = useProgress();
  const saved = new Set(bookmarksOf(state));
  const chapters = (nav?.chapters ?? []).filter(c => saved.has(c.id));

  const groups: { id: string; title: string; chapters: typeof chapters }[] = [];
  for (const c of chapters) {
    const section = nav ? sectionOf(nav, c.id) : undefined;
    const key = section?.id ?? "";
    let g = groups.find(x => x.id === key);
    if (!g) {
      g = { id: key, title: section?.title ?? "", chapters: [] };
      groups.push(g);
    }
    g.chapters.push(c);
  }

  return (
    <PersonalPage title={S.pageTitle} intro={S.pageIntro} path="saved">
      {nav && chapters.length === 0 ? (
        <div className="book-notes-empty">
          <p>{S.pageEmpty}</p>
          <p className="book-notes-empty__hint">{S.pageEmptyHint}</p>
        </div>
      ) : (
        groups.map(g => (
          <section key={g.id} className="book-personal__group" aria-label={g.title}>
            <h2 className="book-personal__group-title">{g.title}</h2>
            <ul className="book-personal__list">
              {g.chapters.map(c => (
                <li key={c.id} className="book-personal__item">
                  <Link to={bookHref(slug, c.path)} className="book-personal__link">
                    <Bookmark aria-hidden="true" size={16} fill="currentColor" />
                    <span className="book-personal__title">{c.title}</span>
                    {c.readingMinutes !== undefined && (
                      <span className="book-personal__meta">
                        {COPY.chapter.minutes(minutes(c.readingMinutes))}
                      </span>
                    )}
                    <StatusMark status={statusOf(c.id)} />
                  </Link>
                  <Button
                    variant="link"
                    size="sm"
                    aria-label={S.removeFor(c.title)}
                    onClick={() => {
                      dispatch({ type: "toggleBookmark", chapterId: c.id, on: false });
                      ui.announce(S.removedAnnounce);
                    }}
                  >
                    {S.remove}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </PersonalPage>
  );
};
