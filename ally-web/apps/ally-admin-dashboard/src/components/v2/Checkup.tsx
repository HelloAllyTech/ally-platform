import React from "react";

/**
 * One measure (DESIGN.md §4 MeasureCard): the plain-words title, the technical word, a large
 * number "of N", a growing bar, a one-line meaning and an explanation shown on request.
 */
export const MeasureCard: React.FC<{
  title: string;
  word: string;
  passed: number;
  total: number;
  unit: string;
  meaning: string;
  explanation: string;
  explain: boolean;
  tone?: "accent" | "good";
  /** Shown instead of "0 of 0" and an empty bar when nothing was asked (chunk 20d-2). */
  empty?: string;
}> = ({
  title,
  word,
  passed,
  total,
  unit,
  meaning,
  explanation,
  explain,
  tone = "accent",
  empty,
}) => {
  const share = total ? Math.round((passed / total) * 100) : 0;
  if (!total && empty) {
    return (
      <article className="ally-card ally-measure" data-testid="measure-card">
        <header className="ally-measure__head">
          <h3 className="ally-measure__title">{title}</h3>
          <span className="ally-measure__word">{word}</span>
        </header>
        <p className="ally-measure__meaning">{empty}</p>
      </article>
    );
  }
  return (
    <article className="ally-card ally-measure" data-testid="measure-card">
      <header className="ally-measure__head">
        <h3 className="ally-measure__title">{title}</h3>
        <span className="ally-measure__word">{word}</span>
      </header>
      <p className="ally-measure__value">
        <strong>{passed}</strong> <span>{unit}</span>
      </p>
      <div
        className={`ally-measure__bar ally-measure__bar--${tone}`}
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={passed}
      >
        <span style={{ width: `${share}%` }} />
      </div>
      <p className="ally-measure__meaning">{meaning}</p>
      {explain ? <p className="ally-measure__explain">{explanation}</p> : null}
    </article>
  );
};
