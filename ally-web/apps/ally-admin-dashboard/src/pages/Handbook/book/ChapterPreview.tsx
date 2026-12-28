import React, { useMemo } from "react";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { Theme } from "@ally-ui-mono/ui-shared";
import type { HandbookChapter } from "@api";
import { en } from "@constants";

import { parseChapterBody, safeHref, type BodyBlock } from "./chapterBody";
import { MermaidBlock } from "../../../components/markdown/MermaidBlock";

/**
 * The chapter as a reader will see it (PLAN §10.5 "preview in the reader"), in light or dark: In
 * short, the body with its Going deeper and Where views differ blocks and diagrams, then Key
 * takeaways. Raw HTML is never rendered, images are dropped and only safe links stay links,
 * exactly as the reader does. Links are shown but not followed: this is a preview.
 */
export const ChapterPreview: React.FC<{ chapter: HandbookChapter; theme: "light" | "dark" }> = ({
  chapter,
  theme,
}) => {
  const copy = en.handbook.chapter;
  const blocks = useMemo(() => parseChapterBody(chapter.bodyMd), [chapter.bodyMd]);

  // Carbon's own white / g100 themes supply the colours, so dark needs no colour of its own.
  return (
    <Theme theme={theme === "dark" ? "g100" : "white"}>
      <article
        className="handbook-preview ds-type-body"
        data-theme={theme}
        data-testid="handbook-chapter-preview"
        aria-label={copy.previewHeading}
      >
        <h1 className="handbook-preview__title">{chapter.title}</h1>
        {chapter.inShort && (
          <aside className="handbook-preview__inshort">
            <h2 className="handbook-preview__eyebrow">{copy.inShort}</h2>
            <p>{chapter.inShort}</p>
          </aside>
        )}
        <Blocks blocks={blocks} />
        {chapter.takeaways.length > 0 && (
          <section className="handbook-preview__takeaways">
            <h2 className="handbook-preview__eyebrow">{copy.takeaways}</h2>
            <ul>
              {chapter.takeaways.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </Theme>
  );
};

const components: Components = {
  // The chapter title is the only h1; body headings start at h2.
  h1: ({ children }) => <h2>{children}</h2>,
  a: ({ href, children }) =>
    safeHref(href) ? (
      <a href={safeHref(href) ?? undefined} onClick={event => event.preventDefault()}>
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
  img: () => null,
  table: ({ children }) => (
    <div className="handbook-preview__table">
      <table>{children}</table>
    </div>
  ),
};

const Md: React.FC<{ text: string }> = ({ text }) => (
  // No rehype-raw and `skipHtml`: raw HTML in the Markdown never becomes elements.
  <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
    {text}
  </ReactMarkdown>
);

const Blocks: React.FC<{ blocks: BodyBlock[] }> = ({ blocks }) => {
  const copy = en.handbook.chapter;
  return (
    <>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "md":
            return <Md key={i} text={block.text} />;
          case "diagram":
            return (
              <figure
                key={i}
                className="handbook-preview__diagram"
                aria-label={block.alt || copy.diagram}
              >
                <MermaidBlock chart={block.code} />
                {block.caption && <figcaption>{block.caption}</figcaption>}
              </figure>
            );
          case "deeper":
            return (
              <details key={i} className="handbook-preview__deeper">
                <summary>
                  <span className="handbook-preview__eyebrow">{copy.goingDeeper}</span>
                  {block.label && <span> {block.label}</span>}
                </summary>
                <Blocks blocks={block.blocks} />
              </details>
            );
          case "views":
            return (
              <aside key={i} className="handbook-preview__views">
                <h2 className="handbook-preview__eyebrow">{copy.viewsDiffer}</h2>
                {block.question && <p className="handbook-preview__question">{block.question}</p>}
                {block.views.map((view, n) => (
                  <div key={n}>
                    <h3>{copy.viewLabels[Math.min(n, copy.viewLabels.length - 1)]}</h3>
                    <Md text={view} />
                  </div>
                ))}
              </aside>
            );
          default:
            return null;
        }
      })}
    </>
  );
};
