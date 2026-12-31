import React from "react";

/** How one checkup question went, as the owner reads it (deck §9, §24). */
export type CheckStatus = "answered" | "declined" | "safe" | "gap" | "fix" | "asking";

export interface CheckRowLabels {
  answered: string;
  declined: string;
  safe: string;
  gap: string;
  fix: string;
  asking: string;
}

/**
 * One checkup question (DESIGN.md §4 CheckRow): a status dot, the question in quotes, a status
 * pill and where the answer came from. With `detail`, the row opens to show it (Q4 H3: why a
 * question needs a fix); `tag` marks it ("Safety question").
 */
export const CheckRow: React.FC<{
  question: string;
  status: CheckStatus;
  source?: string | null;
  labels: CheckRowLabels;
  index?: number;
  tag?: string;
  detail?: React.ReactNode;
}> = ({ question, status, source, labels, index = 0, tag, detail }) => {
  const head = (
    <>
      <span className="ally-check__dot" aria-hidden="true" />
      <span className="ally-check__question">“{question}”</span>
      {tag ? <span className="ally-check__tag ds-type-caption">{tag}</span> : null}
      <span className="ally-check__pill ds-type-body-compact">{labels[status]}</span>
      {source !== undefined ? (
        <span className="ally-check__source ds-type-body-compact">{source || "—"}</span>
      ) : null}
    </>
  );
  return (
    <li
      className={`ally-check ds-type-body ally-check--${status}${detail ? " ally-check--more" : ""} ally-rise`}
      style={{ ["--ally-i" as string]: Math.min(index, 8) }}
      data-testid="check-row"
    >
      {detail ? (
        <details className="ally-check__more">
          <summary className="ally-check__summary">{head}</summary>
          <div className="ds-type-caption text-ds-muted" data-testid="check-row-detail">
            {detail}
          </div>
        </details>
      ) : (
        head
      )}
    </li>
  );
};
