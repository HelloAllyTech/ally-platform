import { useEffect, useRef } from "react";

import { ArrowRight } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { usePageMeta } from "../../blog/usePageMeta";
import { useBookData, useBookUi, useProgress } from "../BookContext";
import { Notice, StorageNote } from "../components/Chrome";
import { ProgressRing, StatusMark } from "../components/Marks";
import { COPY } from "../copy";
import { bookHref, minutes } from "../model/format";

import type { ChromeInfo } from "./ReaderShell";
import type { NavNode } from "../model/tree";

/**
 * A section's (or subsection's) own page — where breadcrumbs and section cards
 * lead (PLAN §9.3). Built from the tree already loaded: no extra request. One
 * dominant action: start or continue this section.
 */
export const SectionOverview = ({
  node,
  setChrome,
}: {
  node: NavNode;
  setChrome: (c: ChromeInfo) => void;
}) => {
  const { slug, nav, frontDoor } = useBookData();
  const ui = useBookUi();
  const { statusOf, readUnder, isRead } = useProgress();
  const location = useLocation();
  const navigate = useNavigate();
  const h1 = useRef<HTMLHeadingElement>(null);
  const trail = (nav?.ancestors(node.id) ?? []).map(a => ({
    id: a.id,
    title: a.title,
    path: a.path,
  }));

  useEffect(() => {
    setChrome({ trail, currentId: undefined, chapterMinutes: null, isChapter: false });
    window.scrollTo({ top: 0 });
    if (location.key !== "default") h1.current?.focus({ preventScroll: true });
    ui.announce(node.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

  usePageMeta({
    title: `${node.title} · ${frontDoor?.title ?? COPY.product}`,
    description: COPY.section.metaDescription(node.title, nav?.chaptersUnder(node.id).length ?? 0),
    url: `${window.location.origin}${bookHref(slug, node.path)}`,
  });

  const chapters = nav?.chaptersUnder(node.id) ?? [];
  const { read, total } = readUnder(node.id);
  const nextUnread = chapters.find(c => !isRead(c.id));
  const notice = (location.state as { notice?: string } | null)?.notice;
  const groups = node.type === "section" ? node.children : [node];

  return (
    <div className="book-article book-overview">
      <StorageNote />
      {notice === "unavailable" && (
        <Notice onDismiss={() => navigate(location.pathname, { replace: true, state: null })}>
          {COPY.states.unavailable}
        </Notice>
      )}
      <header className="book-article__head">
        <h1 ref={h1} tabIndex={-1} className="book-article__title">
          {node.title}
        </h1>
        <p className="book-meta">
          <ProgressRing value={read} total={total} size={20} />
          <span>
            {COPY.section.chapterCount(total)} · {COPY.frontDoor.sectionProgress(read, total)}
          </span>
        </p>
      </header>

      {nextUnread ? (
        <Link className="book-upnext book-upnext--primary" to={bookHref(slug, nextUnread.path)}>
          <span className="book-upnext__eyebrow">
            {read > 0 ? COPY.section.continue : COPY.section.start}
          </span>
          <span className="book-upnext__title">{nextUnread.title}</span>
          <span className="book-upnext__meta">
            {COPY.chapter.minutes(minutes(nextUnread.readingMinutes ?? 1))}
          </span>
          <ArrowRight className="book-upnext__arrow" aria-hidden="true" size={22} />
        </Link>
      ) : (
        total > 0 && <p className="book-overview__done">{COPY.section.done}</p>
      )}

      {groups.map(group => (
        <section
          key={group.id}
          className="book-overview__group"
          aria-labelledby={`grp-${group.id}`}
        >
          {node.type === "section" && (
            <h2 id={`grp-${group.id}`} className="book-overview__heading">
              <Link to={bookHref(slug, group.path)}>{group.title}</Link>
            </h2>
          )}
          <ol
            className="book-overview__list"
            aria-label={node.type === "section" ? undefined : node.title}
          >
            {(group.type === "chapter" ? [group] : (nav?.chaptersUnder(group.id) ?? [])).map(c => (
              <li key={c.id}>
                <Link
                  to={bookHref(slug, c.path)}
                  className="book-overview__chapter"
                  data-status={statusOf(c.id)}
                >
                  <span className="book-overview__title">{c.title}</span>
                  <span className="book-overview__meta">
                    {c.level ? COPY.level[c.level] : ""} ·{" "}
                    {COPY.chapter.minutes(minutes(c.readingMinutes ?? 1))}
                  </span>
                  <StatusMark status={statusOf(c.id)} />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
};
