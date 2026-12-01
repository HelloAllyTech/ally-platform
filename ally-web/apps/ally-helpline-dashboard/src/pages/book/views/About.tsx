import { ArrowLeft, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

import { usePageMeta } from "../../blog/usePageMeta";
import { useBookData } from "../BookContext";
import { AaControl } from "../components/Chrome";
import { COPY } from "../copy";
import { bookHref, shortDate } from "../model/format";

const A = COPY.about;

/**
 * About this handbook (PLAN §9.12): what it is, that AI writes it from curated
 * documents (never naming or describing them), when it last changed, and how to
 * report a mistake.
 */
export const About = () => {
  const { slug, frontDoor } = useBookData();
  usePageMeta({
    title: `${A.title} · ${frontDoor?.title ?? COPY.product}`,
    url: `${window.location.origin}${bookHref(slug, "about")}`,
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
      <main id="book-main" className="book-article book-about" tabIndex={-1}>
        <Link to={bookHref(slug)} className="book-textbtn book-about__back">
          <ArrowLeft aria-hidden="true" size={16} />
          {frontDoor?.title ?? COPY.product}
        </Link>
        <h1 className="book-article__title">{A.title}</h1>
        <p className="book-ai-mark">
          <Sparkles aria-hidden="true" size={14} />
          {COPY.chapter.writtenBy}
        </p>
        <div className="book-prose">
          <h2>{A.whatTitle}</h2>
          <p>{frontDoor?.aboutText}</p>
          <h2>{A.howTitle}</h2>
          <p>{A.how}</p>
          <h2>{A.updatesTitle}</h2>
          <p>{A.updates(frontDoor ? shortDate(frontDoor.publishedAt) : "")}</p>
          <h2>{A.mistakesTitle}</h2>
          <p>{A.mistakes}</p>
          <h2>{A.privacyTitle}</h2>
          <p>{A.privacy}</p>
        </div>
      </main>
    </div>
  );
};
