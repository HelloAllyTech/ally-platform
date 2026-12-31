import React, { useContext } from "react";

import { ReactReduxContext } from "react-redux";

import { CrisisNumberView, useGetCrisisNumbersQuery } from "./crisisNumbersApi";
import { CRISIS_NUMBERS_COPY as C } from "./crisisNumbersCopy";
import { Group } from "../fields";

const day = (iso: string | null): string | null => {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};

const SourceCell: React.FC<{ row: CrisisNumberView }> = ({ row }) => {
  if (row.from === "owner") return <>{C.confirmedByYou}</>;
  if (!row.source) return null;
  return row.sourceUrl ? (
    <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
      {row.source}
    </a>
  ) : (
    <>{row.source}</>
  );
};

const CrisisNumbersTable: React.FC<{ botId: string }> = ({ botId }) => {
  const { data, isLoading, isError } = useGetCrisisNumbersQuery(botId);
  // A response without a list is shown as a load failure, never a broken Settings page.
  const numbers = Array.isArray(data?.numbers) ? data.numbers : null;
  return (
    <Group title={C.title} hint={C.always} testId="safety-crisis-numbers" block="crisis-numbers">
      {isError || (!isLoading && data && !numbers) ? (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {C.loadFailed}
        </p>
      ) : isLoading || !numbers ? null : numbers.length === 0 ? (
        <p className="ds-type-body-compact text-ds-muted">{C.noNumbers}</p>
      ) : (
        <>
          <table
            className="ally-table ds-type-body-compact text-ds-muted"
            data-testid="crisis-numbers-table"
          >
            <thead>
              <tr>
                <th scope="col">{C.number}</th>
                <th scope="col">{C.source}</th>
                <th scope="col">{C.lastChecked}</th>
              </tr>
            </thead>
            <tbody>
              {numbers.map(row => (
                <tr key={`${row.from}-${row.number}`}>
                  <th scope="row">
                    <span className="ally-field__label ds-type-label">{row.number}</span>{" "}
                    <span>{row.name}</span>
                  </th>
                  <td>
                    <SourceCell row={row} />
                  </td>
                  <td>
                    {day(row.lastChecked) ?? C.unknownDate}
                    {typeof row.checkAgainDays === "number" && (
                      <p
                        className="ally-error-gap ds-type-caption text-ds-danger"
                        data-testid="crisis-number-check-again"
                      >
                        {C.checkAgain(row.checkAgainDays)}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ally-field__hint ds-type-body-compact">{C.checks}</p>
        </>
      )}
    </Group>
  );
};

/**
 * OX1 §6: Setup → Safety, the helpline numbers its crisis replies can give, each with its source
 * and when it was last checked. Read-only. Ally admins also see which are due a re-check (D6);
 * owners never do, and the number keeps working either way.
 */
export const CrisisNumbers: React.FC<{ botId: string }> = ({ botId }) =>
  // Rendered only inside the app's store (screen tests that mount Safety alone have none).
  useContext(ReactReduxContext) ? <CrisisNumbersTable botId={botId} /> : null;
