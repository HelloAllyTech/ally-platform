import React from "react";

import { Button } from "@ally-ui-mono/design-system";

export interface DesignCardLabels {
  bestFor: string;
  will: string;
  wont: string;
  choose: string;
  comingSoon: string;
  recommended?: string;
}

/** A design (DESIGN.md §4). The Coming soon variant is dimmed, with a badge and no button. */
export const DesignCard: React.FC<{
  title: string;
  bestFor?: string;
  will?: string[];
  wont?: string[];
  sample?: { from: string; text: string }[];
  body?: string;
  comingSoon?: boolean;
  chosen?: boolean;
  canChoose?: boolean;
  labels: DesignCardLabels;
  index?: number;
  onChoose?: () => void;
  /** The purpose the builder suggests (chunk 20a-2). */
  recommended?: boolean;
  /** What it honestly can't do yet, under what it won't do. */
  limit?: string;
}> = ({
  title,
  bestFor,
  will = [],
  wont = [],
  sample = [],
  body,
  comingSoon,
  chosen,
  canChoose,
  labels,
  index = 0,
  onChoose,
  recommended,
  limit,
}) => (
  <section
    className="ally-design ally-rise"
    data-recommended={Boolean(recommended)}
    data-soon={Boolean(comingSoon)}
    data-chosen={Boolean(chosen)}
    style={{ ["--ally-i" as string]: Math.min(index, 8) }}
  >
    <div className="ally-design__head">
      <h2 className="ally-design__title ds-type-h1">{title}</h2>
      {comingSoon && <span className="ally-badge">{labels.comingSoon}</span>}
      {recommended && labels.recommended && (
        <span className="ally-badge ally-badge--accent">{labels.recommended}</span>
      )}
    </div>
    {comingSoon ? (
      <p className="ds-type-body text-ds-ink-2 ally-flush">{body}</p>
    ) : (
      <>
        {bestFor && (
          <p className="ds-type-caption text-ds-muted ally-flush">
            <strong>{labels.bestFor}</strong> {bestFor}
          </p>
        )}
        <div>
          <span className="ds-type-label text-ds-muted">{labels.will}</span>
          <ul className="ally-design__will ds-type-body-compact">
            {will.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        {wont.length > 0 && (
          <div>
            <span className="ds-type-label text-ds-muted">{labels.wont}</span>
            <ul className="ally-design__wont ds-type-body-compact">
              {wont.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {limit && (
          <p className="ds-type-caption text-ds-muted ally-flush ally-design__limit">{limit}</p>
        )}
        {sample.length > 0 && (
          <div className="ally-design__sample ds-type-body-compact">
            {sample.map((line, i) => (
              <p key={i} data-from={line.from}>
                {line.text}
              </p>
            ))}
          </div>
        )}
        {canChoose && onChoose && (
          <div className="ally-design__choose">
            <Button variant={chosen ? "primary" : "secondary"} fullWidth onClick={onChoose}>
              {labels.choose}
            </Button>
          </div>
        )}
      </>
    )}
  </section>
);
