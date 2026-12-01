import { type ReactNode } from "react";

import { ArrowLeft } from "lucide-react";
import { Link, NavLink } from "react-router-dom";

import { usePageMeta } from "../../blog/usePageMeta";
import { useBookData } from "../BookContext";
import { AaControl } from "../components/Chrome";
import { SyncLine } from "../components/SyncLine";
import { COPY } from "../copy";
import { bookHref } from "../model/format";

/**
 * The frame for the reader's own pages — Saved and My notes: the same slim bar as
 * About, a back link, a two-way switch between the pages, and the one line that says
 * where this data lives. Private by nature, so never offered to search engines.
 */
export const PersonalPage = ({
  title,
  intro,
  path,
  children,
}: {
  title: string;
  intro: string;
  path: "saved" | "notes";
  children: ReactNode;
}) => {
  const { slug, frontDoor } = useBookData();
  usePageMeta({
    title: `${title} · ${frontDoor?.title ?? COPY.product}`,
    url: `${window.location.origin}${bookHref(slug, path)}`,
    robots: "noindex, nofollow",
  });
  return (
    <div className="book-front">
      <header className="book-front__bar">
        <Link to={bookHref(slug)} className="book-wordmark">
          {COPY.product}
        </Link>
        <div className="book-front__tools">
          <AaControl />
        </div>
      </header>
      <main id="book-main" className="book-article book-personal" tabIndex={-1}>
        <Link to={bookHref(slug)} className="book-textbtn book-about__back">
          <ArrowLeft aria-hidden="true" size={16} />
          {COPY.save.back}
        </Link>
        <nav className="book-personal__tabs" aria-label={COPY.product}>
          <NavLink to={bookHref(slug, "saved")} className="book-personal__tab">
            {COPY.save.savedLink}
          </NavLink>
          <NavLink to={bookHref(slug, "notes")} className="book-personal__tab">
            {COPY.save.myNotesLink}
          </NavLink>
        </nav>
        <h1 className="book-article__title">{title}</h1>
        <p className="book-personal__intro">{intro}</p>
        <SyncLine className="book-syncline--page" />
        {children}
      </main>
    </div>
  );
};
