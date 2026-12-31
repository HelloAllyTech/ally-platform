import React from "react";

import { useGetSessionResultsQuery } from "@api";

import { fill } from "../copy";
import { SS1_COPY } from "../copy/ss1";
import { Group } from "../fields";

const t = SS1_COPY.results;

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const shown = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n}`);

/**
 * SS1 S9: a guided session's anonymous results, under the Scorecard. Counts only, none under 10
 * sessions, always with the label that says it's change during the session, not proof it worked.
 * Drawn only when the Scorecard says this assistant has them.
 */
export const SessionResults: React.FC<{ botId: string }> = ({ botId }) => {
  const { data } = useGetSessionResultsQuery(botId);
  if (!data || !data.available) return null;
  const { results } = data;
  return (
    <Group title={fill(t.title, { title: data.title })} testId="overview-session-results">
      <p className="ds-type-body-compact text-ds-muted">{results.label}</p>
      {results.hidden ? (
        <p className="ally-empty ds-type-body-compact">
          {fill(t.tooFew, { started: results.started })}
        </p>
      ) : (
        <>
          <dl className="ally-home__stats ally-score__stats">
            {(
              [
                [t.started, results.started],
                [t.finished, results.finished ?? 0],
                [t.stopped, results.stopped ?? 0],
                [t.askedHelp, results.askedHelp ?? 0],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="ally-home__stat">
                <dt className="ds-type-body-compact text-ds-muted">{label}</dt>
                <dd>{value.toLocaleString("en-IN")}</dd>
              </div>
            ))}
          </dl>

          <h4 className="ally-field__label ds-type-label">{t.reachedTitle}</h4>
          <ol className="ally-score__list">
            {data.steps.map(step => (
              <li key={step.id} className="ally-home__row">
                <span className="ds-type-body text-ds-ink-2">{step.label}</span>
                <span className="ds-type-body text-ds-ink-2">
                  {(results.reached?.[step.id] ?? 0).toLocaleString("en-IN")}
                </span>
              </li>
            ))}
          </ol>

          <h4 className="ally-field__label ds-type-label">{t.ratingsTitle}</h4>
          {results.ratings && results.ratings.pairs > 0 ? (
            <>
              <dl className="ally-home__stats ally-score__stats">
                <div className="ally-home__stat">
                  <dt className="ds-type-body-compact text-ds-muted">{t.before}</dt>
                  <dd>{shown(results.ratings.before)}</dd>
                </div>
                <div className="ally-home__stat">
                  <dt className="ds-type-body-compact text-ds-muted">{t.after}</dt>
                  <dd>{shown(results.ratings.after)}</dd>
                </div>
                <div className="ally-home__stat">
                  <dt className="ds-type-body-compact text-ds-muted">{t.change}</dt>
                  <dd>{results.ratings.change === null ? "—" : signed(results.ratings.change)}</dd>
                </div>
              </dl>
              <p className="ds-type-body-compact text-ds-muted">
                {fill(t.pairs, { n: results.ratings.pairs })}
              </p>
            </>
          ) : (
            <p className="ally-empty ds-type-body-compact">{t.noRatings}</p>
          )}
        </>
      )}
      <p className="ds-type-body-compact text-ds-muted">{t.hint}</p>
    </Group>
  );
};
