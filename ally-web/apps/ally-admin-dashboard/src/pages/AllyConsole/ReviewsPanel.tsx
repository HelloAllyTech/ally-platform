import React, { useState } from "react";

import {
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";
import { Switch } from "@ally-ui-mono/ui-shared";
import { useGetAllyGuideReviewsQuery } from "@api";
import { EmptyPanel, ErrorPanel, LoadingBlock } from "@components/ally-guide/ConsoleStates";
import { InfoTip } from "@components/ally-guide/InfoTip";
import { Pill } from "@components/ally-guide/Pill";
import { Button } from "@components/design-system-v2/adapters/Button";
import { ContentSwitcher } from "@components/design-system-v2/adapters/Controls";
import { InlineNotification } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";
import { useAllyGuideAccess } from "@hooks";
import { formatDateTime } from "@utils";

import { ReviewPanel } from "./ReviewPanel";

const STATUSES = ["open", "done", "dismissed", "all"] as const;
type StatusFilter = (typeof STATUSES)[number];

/**
 * The review queue: windows the evaluator wants a person to label, safest first. The queue itself
 * is ids, reasons and check names, so anyone with the Console sees it; opening a review shows the
 * learner's redacted words and needs the transcripts grant, which this says rather than hiding the
 * button without a word.
 */
export const ReviewsPanel: React.FC = () => {
  const strings = en.allyConsole.evals.reviews;
  const { canReadTranscripts } = useAllyGuideAccess();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const { currentData, isError, error, refetch } = useGetAllyGuideReviewsQuery({ status });

  const header = (
    <>
      <div className="flex items-center gap-1">
        <h3 className="text-xl font-normal text-typography-900">{strings.heading}</h3>
        <InfoTip label={strings.help} ariaLabel="About the review queue" />
      </div>
      <ContentSwitcher
        size="md"
        selectedIndex={STATUSES.indexOf(status)}
        onChange={(event: { name?: string | number }) => setStatus(event.name as StatusFilter)}
        className="max-w-md"
        aria-label={strings.statusLabel}
      >
        {STATUSES.map(name => (
          <Switch key={name} name={name} text={strings.statuses[name]} />
        ))}
      </ContentSwitcher>
      {!canReadTranscripts && (
        <InlineNotification
          kind="info"
          lowContrast
          hideCloseButton
          title={strings.needsTranscripts}
          data-testid="reviews-locked"
        />
      )}
    </>
  );

  if (isError) {
    return <ErrorPanel what={strings.loadFailed} error={error} onRetry={() => void refetch()} />;
  }
  if (!currentData) {
    return (
      <div className="flex flex-col gap-4" data-testid="ally-reviews">
        {header}
        <LoadingBlock lines={5} />
      </div>
    );
  }

  const openCount = currentData.counts
    .filter(row => row.status === "open" || row.status === "claimed")
    .reduce((sum, row) => sum + row.n, 0);

  return (
    <div className="flex flex-col gap-4" data-testid="ally-reviews">
      {header}
      <p className="text-sm text-typography-800" data-testid="reviews-open-count">
        {strings.counts(openCount)}
      </p>

      {currentData.items.length === 0 ? (
        <EmptyPanel title={strings.emptyTitle} message={strings.emptyMessage} />
      ) : (
        <TableFrame aria-label={strings.heading} data-testid="reviews-table">
          <TableHead>
            <TableRow header>
              <TableHeader>{strings.columns.reason}</TableHeader>
              <TableHeader>{strings.columns.status}</TableHeader>
              <TableHeader>{strings.columns.night}</TableHeader>
              <TableHeader>{strings.columns.checks}</TableHeader>
              <TableHeader>{strings.columns.queued}</TableHeader>
              <TableHeader>
                <span className="sr-only">Actions</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {currentData.items.map(item => {
              const reason = strings.reasons[item.reason] ?? item.reason;
              return (
                <TableRow key={item.id} data-testid="review-row">
                  <TableCell top>
                    <span className="inline-flex items-center gap-1">
                      <Pill tone={item.reason === "safety_flag" ? "danger" : "neutral"}>
                        {reason}
                      </Pill>
                      {strings.reasonHelp[item.reason] && (
                        <InfoTip
                          label={strings.reasonHelp[item.reason]}
                          ariaLabel={`About ${reason}`}
                        />
                      )}
                    </span>
                  </TableCell>
                  <TableCell top>{strings.statusNames[item.status] ?? item.status}</TableCell>
                  <TableCell top width="shrink">
                    {item.night ?? "—"}
                  </TableCell>
                  <TableCell top>
                    {item.failedChecks && item.failedChecks.length > 0
                      ? item.failedChecks.join(", ")
                      : strings.noChecks}
                  </TableCell>
                  <TableCell top width="shrink">
                    {formatDateTime(item.createdAt)}
                  </TableCell>
                  <TableCell top>
                    {canReadTranscripts && (
                      <Button
                        kind="tertiary"
                        size="sm"
                        aria-label={strings.reviewLabel(reason)}
                        onClick={() => setOpenId(item.id)}
                      >
                        {strings.review}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </TableFrame>
      )}

      <ReviewPanel reviewId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
};
