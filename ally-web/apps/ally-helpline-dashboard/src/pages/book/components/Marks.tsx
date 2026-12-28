import { Check } from "lucide-react";

import { Button } from "@ally-ui-mono/design-system";

import { COPY } from "../copy";

import type { ChapterStatus } from "../model/status";

const M = COPY.marks;

/**
 * The one mark a Contents row carries (PLAN §9.5). Shape and text, never colour
 * alone: New is a worded pill, Updated a dot whose word appears on hover/focus of
 * the row (and is always in its accessible name), Read a tick. Unread: nothing.
 */
export const StatusMark = ({ status }: { status: ChapterStatus }) => {
  if (status === "none") return null;
  if (status === "new") return <span className="book-mark book-mark--new">{M.new}</span>;
  if (status === "updated")
    return (
      <span className="book-mark book-mark--updated">
        <span className="book-mark__dot" aria-hidden="true" />
        <span className="book-mark__word">{M.updated}</span>
      </span>
    );
  return (
    <span className="book-mark book-mark--read">
      <Check aria-hidden="true" size={14} strokeWidth={2.5} />
      <span className="book-visually-hidden">{M.read}</span>
    </span>
  );
};

/** The four-line legend, from the foot of Contents or the Aa panel's help. */
export const MarksLegend = ({ onClose }: { onClose: () => void }) => (
  <div className="book-legend" role="region" aria-label={M.legendTitle}>
    <h3 className="book-legend__title">{M.legendTitle}</h3>
    <ul className="book-legend__list">
      <li>
        <StatusMark status="new" /> <span>{M.legendNew}</span>
      </li>
      <li>
        <span className="book-mark book-mark--updated book-mark--open">
          <span className="book-mark__dot" aria-hidden="true" />
        </span>{" "}
        <span>{M.legendUpdated}</span>
      </li>
      <li>
        <StatusMark status="read" /> <span>{M.legendRead}</span>
      </li>
      <li>
        <span className="book-mark book-mark--none" aria-hidden="true" />{" "}
        <span>{M.legendNone}</span>
      </li>
    </ul>
    <Button variant="link" size="sm" onClick={onClose}>
      {M.gotIt}
    </Button>
  </div>
);

/** A thin ring for section progress. Decorative: the "3/8" text beside it carries the meaning. */
export const ProgressRing = ({
  value,
  total,
  size = 18,
}: {
  value: number;
  total: number;
  size?: number;
}) => {
  const r = (size - 3) / 2;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <svg
      className="book-ring"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <circle
        className="book-ring__track"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={2.5}
      />
      <circle
        className="book-ring__fill"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={2.5}
        strokeDasharray={`${c * frac} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        strokeLinecap="round"
      />
    </svg>
  );
};
