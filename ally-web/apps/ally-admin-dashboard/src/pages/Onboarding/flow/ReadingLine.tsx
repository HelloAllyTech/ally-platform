import React from "react";

import "./ReadingLine.css";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/** UX3 Part 2: the reading line's words. // COPY: needs approval */
export const READING_LINE_COPY = {
  starting: "Starting to read…",
  reading: "Reading {what}…",
  pages: "{n} pages",
  pageOne: "1 page",
  facts: "{n} facts so far",
  factOne: "1 fact so far",
  done: "Read {what} · {facts}",
  doneFacts: "{n} facts",
  doneFactOne: "1 fact",
  doneLabel: "Done",
  /** Read, but its facts aren't in yet. */
  learning: "Read {what}. Finding the facts…",
  failed: "Couldn't read {what}",
} as const;

const C = READING_LINE_COPY;

/** Drawn marks, the same in every font (a "√" glyph was U26). */
const Mark: React.FC<{ state: ReadingItem["state"] }> = ({ state }) => (
  <svg className="ally-reading__mark" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    {state === "done" ? (
      <path
        d="M2.5 6.4 5 8.8l4.6-5.3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : state === "failed" ? (
      <>
        <path d="M6 2.5v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="6" cy="9.2" r="1" fill="currentColor" />
      </>
    ) : (
      <circle cx="6" cy="6" r="2" fill="currentColor" />
    )}
  </svg>
);

export interface ReadingItem {
  key: string;
  title: string;
  state: "busy" | "done" | "failed";
}

/**
 * UX3 Part 2: the one animated motif. A thin line while it reads, what it has read appearing below
 * it (the last three), and the facts counted as they come. Shared by the onboarding's screens 3 and
 * 4 and the home's What it reads from. With reduced motion nothing slides; the words still change.
 */
export const ReadingLine: React.FC<{
  /** What's being read: the website's name, or the documents. */
  what: string;
  items: ReadingItem[];
  facts: number;
  /** Pages read so far, when a website is being read. */
  pages?: number;
}> = ({ what, items, facts, pages }) => {
  if (!items.length) return null;
  const allFailed = items.every(i => i.state === "failed");
  // Read, but no facts yet: still working, never "Done · 0 facts".
  const learning = !allFailed && !items.some(i => i.state === "busy") && facts === 0;
  const busy = items.some(i => i.state === "busy") || learning;
  const done = items.filter(i => i.state === "done").length;
  const share = busy ? Math.max(0.08, done / items.length) : 1;
  const factLine = fill(facts === 1 ? C.factOne : C.facts, { n: facts });
  const pageLine = pages ? fill(pages === 1 ? C.pageOne : C.pages, { n: pages }) : null;
  const title = allFailed
    ? fill(C.failed, { what })
    : learning
      ? fill(C.learning, { what })
      : busy
        ? [fill(C.reading, { what }), pageLine].filter(Boolean).join(" ")
        : fill(C.done, {
            what,
            facts: fill(facts === 1 ? C.doneFactOne : C.doneFacts, { n: facts }),
          });
  const state = allFailed ? "failed" : busy ? "busy" : "done";
  return (
    <div className="ally-reading" data-state={state} role="status" data-testid="reading-line">
      <div className="ally-reading__head ds-type-body-compact">
        <strong>{title}</strong>
        <span>{busy ? factLine : allFailed ? "" : C.doneLabel}</span>
      </div>
      <div className="ally-reading__bar" aria-hidden="true">
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      <ul className="ally-reading__items ds-type-caption">
        {items.slice(-3).map(item => (
          <li key={item.key} data-state={item.state}>
            <Mark state={item.state} />
            {item.title}
          </li>
        ))}
      </ul>
    </div>
  );
};
