import { Fragment, type ReactNode } from "react";

/**
 * Search snippets arrive as HTML in which only <mark> is allowed (CONTRACT
 * `SearchHit.snippet`). Rather than sanitising a string and injecting it, the
 * snippet is parsed into an inert document and rebuilt as React text and <mark>
 * elements: every other tag contributes only its text, so nothing the server (or
 * anyone upstream of it) puts in a snippet can become markup on the page.
 */
export type SnippetPart = { text: string; mark: boolean };

export const snippetParts = (html: string): SnippetPart[] => {
  if (!html) return [];
  // DOMParser documents are inert: scripts don't run, images don't load.
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const parts: SnippetPart[] = [];
  const push = (text: string, mark: boolean) => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last && last.mark === mark) last.text += text;
    else parts.push({ text, mark });
  };
  const walk = (node: Node, inMark: boolean) => {
    node.childNodes.forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) push(child.textContent ?? "", inMark);
      else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = (child as Element).tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "template") return;
        walk(child, inMark || tag === "mark");
      }
    });
  };
  walk(doc.body, false);
  return parts.map(p => ({ ...p, text: p.text.replace(/\s+/g, " ") }));
};

export const Snippet = ({ html }: { html: string }): ReactNode => (
  <>
    {snippetParts(html).map((p, i) =>
      p.mark ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>,
    )}
  </>
);
