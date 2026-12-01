import { useEffect } from "react";

/**
 * Puts JSON-LD in the page's <head> while a page is open and removes it when the
 * page is left, so a client-side move to another chapter never leaves the last
 * chapter's data behind. The script's text is set as text (never parsed as HTML),
 * so nothing in the data can close the tag.
 */
export const useJsonLd = (blocks: object[] | null) => {
  const key = blocks ? JSON.stringify(blocks) : "";
  useEffect(() => {
    if (!key) return undefined;
    const list = JSON.parse(key) as object[];
    const nodes = list.map(block => {
      const el = document.createElement("script");
      el.type = "application/ld+json";
      el.setAttribute("data-book-jsonld", "");
      el.textContent = JSON.stringify(block);
      document.head.appendChild(el);
      return el;
    });
    return () => nodes.forEach(n => n.remove());
  }, [key]);
};
