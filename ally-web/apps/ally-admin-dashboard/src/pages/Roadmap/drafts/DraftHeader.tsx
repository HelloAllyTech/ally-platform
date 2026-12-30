import React from "react";

import { en } from "@constants";

import { displayCode } from "../../../constants/ideaCode";
import { shortDate } from "../../Opportunity/utils/copy";
import { BANNER_TONE } from "../components/OpportunityHeader";
import { Tracker } from "../components/Tracker";

/** The title a draft shows: its first line, or a placeholder until there are words. */
export const draftTitleOf = (text: string): string => {
  const line = text.split("\n").find(l => l.trim());
  return line ? line.trim().slice(0, 140) : en.roadmapV2.draft.untitled;
};

/**
 * A draft's card header: the same banner a submitted idea carries (OpportunityHeader), so the card
 * is one card from the first click. The grey top edge and the "Rough idea" tag say where it is;
 * the code is its own for life; the title follows what is written; the structured fields (goal,
 * author, when it was started) sit under it. The card grows from here: submitting does not make a
 * new card, it moves this one along the tracker.
 */
export const DraftHeader: React.FC<{
  code?: string;
  title: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** Right-hand controls: the save line, checks pill, hand-over, the ⋯ menu. */
  actions?: React.ReactNode;
  /** The goal selector. */
  goal?: React.ReactNode;
  author?: { id: number; name: string };
  createdAt?: string;
  status: string;
}> = ({ code, title, headingRef, actions, goal, author, createdAt, status }) => {
  const copy = en.roadmapV2.draft;
  const started = createdAt ? shortDate(createdAt) : "";
  return (
    <header
      aria-label={copy.pageLabel}
      className={`flex shrink-0 flex-col gap-2 border-b px-4 py-3 ${BANNER_TONE.rough_idea}`}
    >
      <div className="flex items-start gap-2">
        {code && (
          <span className="shrink-0 pt-1 text-xs tabular-nums text-typography-secondary">
            {displayCode(code)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="m-0 break-words text-lg font-semibold text-typography-primary outline-none"
          >
            {title}
          </h1>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {(goal || author?.name || started) && (
        <div
          role="group"
          aria-label={copy.headerFields}
          className="flex flex-wrap items-end gap-x-4 gap-y-2"
        >
          {goal}
          {(author?.name || started) && (
            <p className="m-0 flex flex-wrap items-center gap-x-3 text-xs text-typography-600">
              {author?.name && <span>{copy.draftedBy(author.name)}</span>}
              {started && <span>{copy.startedOn(started)}</span>}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Tracker stage="rough_idea" />
        <p className="m-0 text-sm text-typography-secondary" aria-live="polite">
          {status}
        </p>
      </div>
    </header>
  );
};
