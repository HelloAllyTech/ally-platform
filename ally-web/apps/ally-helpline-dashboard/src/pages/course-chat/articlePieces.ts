import { ArticleQuestion } from "@types";

import { splitArticleHtml } from "../track-player/components/players/articleSegments";

/** One chat message's worth of an article: a short run of its text, or one of its questions. */
export type ArticlePiece =
  | { kind: "html"; key: string; html: string }
  | { kind: "question"; key: string; question: ArticleQuestion };

/** About how many words a message holds before the next block starts a new one. */
const WORDS_PER_PIECE = 70;

const HEADINGS = new Set(["H1", "H2", "H3"]);

/** Serialise one node back to markup, escaping text (unlike `textContent`). */
const serialize = (node: Node): string => {
  if (node.nodeType === Node.ELEMENT_NODE) return (node as Element).outerHTML;
  if (node.nodeType === Node.TEXT_NODE) {
    const holder = node.ownerDocument!.createElement("div");
    holder.appendChild(node.cloneNode());
    return holder.innerHTML;
  }
  return "";
};

const wordsIn = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const MEDIA_SELECTOR = "img, picture, video, audio, iframe, svg, table, hr";

/** Split one run of article prose into message-sized pieces, on block boundaries only. */
const splitProse = (html: string): string[] => {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const pieces: string[] = [];
  let buffer = "";
  let words = 0;
  let hasBody = false;

  const flush = () => {
    if (buffer.trim()) pieces.push(buffer);
    buffer = "";
    words = 0;
    hasBody = false;
  };

  for (const node of Array.from(body.childNodes)) {
    const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : null;
    const text = (node.textContent ?? "").replace(/[\s\u00a0\u200b]+/g, " ").trim();
    const shows =
      text.length > 0 ||
      Boolean(element?.matches(MEDIA_SELECTOR)) ||
      Boolean(element?.querySelector(MEDIA_SELECTOR));
    // What an editor leaves behind (`<p></p>`, `<p><br></p>`) is not a message.
    if (!shows) continue;

    const isHeading = Boolean(element && HEADINGS.has(element.tagName));
    // A heading opens a new message and stays with the text under it.
    if (isHeading && hasBody) flush();
    buffer += serialize(node);
    words += wordsIn(text);
    if (!isHeading) {
      hasBody = true;
      if (words >= WORDS_PER_PIECE) flush();
    }
  }
  flush();
  return pieces;
};

/**
 * An article as the chat tells it: its own text, in its own order, cut into short messages, with
 * each inline question where the author put it. Nothing is rewritten or summarised, so what the
 * learner reads in the chat is exactly what the step-by-step course shows.
 */
export function articlePieces(html: string, questions: ArticleQuestion[] = []): ArticlePiece[] {
  const pieces: ArticlePiece[] = [];
  for (const segment of splitArticleHtml(html, questions)) {
    if (segment.kind === "question") {
      pieces.push({ kind: "question", key: segment.key, question: segment.question });
      continue;
    }
    for (const part of splitProse(segment.html)) {
      pieces.push({ kind: "html", key: `p-${pieces.length}`, html: part });
    }
  }
  return pieces;
}
