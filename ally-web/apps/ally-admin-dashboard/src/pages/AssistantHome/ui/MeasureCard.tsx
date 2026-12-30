import React from "react";

import { Card, Progress, Tag } from "@ally-ui-mono/design-system";

import "./measure.css";

/**
 * One measure of the Checkup: the plain-words title, the technical word, a large number, a bar,
 * a one-line meaning and an explanation shown on request.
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
  /** Shown instead of "0 of 0" and an empty bar when nothing was asked. */
  empty?: string;
}> = ({ title, word, passed, total, unit, meaning, explanation, explain, empty }) => {
  const share = total ? (passed / total) * 100 : 0;
  const head = (
    <header className="ally-measure__head">
      <h3 className="ally-measure__title ds-type-h4">{title}</h3>
      <Tag>{word}</Tag>
    </header>
  );
  if (!total && empty) {
    return (
      <Card data-testid="measure-card">
        <div className="ally-measure">
          {head}
          <p className="ally-measure__text">{empty}</p>
        </div>
      </Card>
    );
  }
  return (
    <Card data-testid="measure-card">
      <div className="ally-measure">
        {head}
        <p className="ally-measure__value">
          <strong className="ds-type-display">{passed}</strong> <span>{unit}</span>
        </p>
        <Progress value={share} label={title} />
        <p className="ally-measure__text">{meaning}</p>
        {explain ? (
          <p className="ally-measure__text ally-measure__text--quiet">{explanation}</p>
        ) : null}
      </div>
    </Card>
  );
};
