import React from "react";

import { Components } from "react-markdown";
import { Link } from "react-router-dom";

import { en } from "@constants";

import { citationCodeFromHref, citationHref, splitCitations } from "./citations";
import { sharedMarkdownComponents } from "../markdown/markdownComponents";

import "../markdown/markdown.css";

/**
 * A cited Context Library entry — a principle, a catalogue item — drawn as a small chip that opens
 * it in the Context Library. In a new tab, so following a citation never takes you out of the
 * session you are reading.
 */
export const CitationChip: React.FC<{ code: string }> = ({ code }) => (
  <Link
    to={citationHref(code)}
    target="_blank"
    rel="noreferrer"
    aria-label={en.contextLibrary.citationOpen(code)}
    title={en.contextLibrary.citationOpen(code)}
    data-testid="context-citation"
    className="ds-type-caption ally-md__citation"
  >
    {code}
  </Link>
);

/** Plain text with any `[FP-0142]` (or `[LD-…]`, `[CC-…]`) in it drawn as chips. */
export const CitedText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {splitCitations(text).map((segment, i) =>
      segment.kind === "code" ? (
        <CitationChip key={i} code={segment.code} />
      ) : (
        <React.Fragment key={i}>{segment.text}</React.Fragment>
      ),
    )}
  </>
);

const SharedLink = sharedMarkdownComponents.a as React.FC<
  React.AnchorHTMLAttributes<HTMLAnchorElement>
>;

/**
 * The shared markdown map, with links made by `linkCitations` drawn as chips. Every other link
 * renders exactly as before.
 */
export const citationMarkdownComponents: Components = {
  ...sharedMarkdownComponents,
  // The shared renderer reads only `href` and `children`, so those are all it is passed.
  a: ({ children, href }) => {
    const code = citationCodeFromHref(href);
    if (code) return <CitationChip code={code} />;
    return <SharedLink href={href}>{children}</SharedLink>;
  },
};
