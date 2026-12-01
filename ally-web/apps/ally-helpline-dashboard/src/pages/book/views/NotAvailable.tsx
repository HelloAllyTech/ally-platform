import { BookOpen } from "lucide-react";

import { usePageMeta } from "../../blog/usePageMeta";
import { COPY } from "../copy";

/**
 * The book is Hidden or not built yet (PLAN §9.13): one calm sentence, no broken
 * chrome, and kept out of search results.
 */
export const NotAvailable = () => {
  usePageMeta({ title: COPY.product, robots: "noindex, nofollow" });
  return (
    <main id="book-main" className="book-preparing" tabIndex={-1}>
      <BookOpen aria-hidden="true" size={32} className="book-preparing__icon" />
      <h1 className="book-preparing__title">{COPY.states.preparingTitle}</h1>
      <p className="book-preparing__body">{COPY.states.preparingBody}</p>
    </main>
  );
};
