import React, { useState } from "react";

import { Button, Card } from "@ally-ui-mono/design-system";
import { useGetBookChangesQuery } from "@api";
import type { BookSource } from "@api";

import { summaryLines } from "./bookState";
import { BOOK } from "./copy";
import { dateTime } from "../../pages/AssistantHome/dates";

/**
 * The plain summary after an upload, crawl or re-sync (K3): what was added and how it was sorted,
 * with "See what changed" (the knowledge change log). The story also asks for one Undo for the
 * whole operation; ally-be has no route for that yet, so none is shown rather than a dead button.
 */
export const UploadSummary: React.FC<{
  botId: string;
  source: BookSource;
  onDismiss: () => void;
}> = ({ botId, source, onDismiss }) => {
  const [showing, setShowing] = useState(false);
  const changes = useGetBookChangesQuery(botId, { skip: !showing });
  const lines = summaryLines(source);
  if (!lines) return null;
  return (
    <Card>
      <section
        className="ally-kb__summary"
        aria-labelledby={`sum-${source.id}`}
        data-testid="upload-summary"
      >
        <h3 id={`sum-${source.id}`} className="ally-home__subhead">
          {BOOK.summary.heading}
        </h3>
        <p>{lines.join(" ")}</p>
        <div className="ally-btn-row">
          <Button
            variant="secondary"
            type="button"
            aria-expanded={showing}
            onClick={() => setShowing(s => !s)}
          >
            {showing ? BOOK.summary.hide : BOOK.summary.see}
          </Button>
          <Button variant="ghost" type="button" onClick={onDismiss}>
            {BOOK.summary.dismiss}
          </Button>
        </div>
        {showing && (
          <div data-testid="summary-changes">
            <h4 className="ds-type-label text-ds-muted">{BOOK.summary.changesHeading}</h4>
            {changes.isLoading ? (
              <p className="ds-type-body-compact text-ds-muted">{BOOK.loading}</p>
            ) : changes.isError ? (
              <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
                {BOOK.summary.changesFailed}
              </p>
            ) : changes.data?.changes.length ? (
              <ul className="ally-kb__changes">
                {changes.data.changes.slice(0, 20).map(change => (
                  <li key={change.id}>
                    <span>{change.summary}</span>{" "}
                    <span className="ds-type-body-compact text-ds-muted">
                      {dateTime(change.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ds-type-body-compact text-ds-muted">{BOOK.summary.changesEmpty}</p>
            )}
          </div>
        )}
      </section>
    </Card>
  );
};
