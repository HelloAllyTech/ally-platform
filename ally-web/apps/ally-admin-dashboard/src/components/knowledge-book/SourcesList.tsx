import React, { useState } from "react";

import { Button, HelpPopover } from "@ally-ui-mono/design-system";
import {
  useArchiveBookSourceMutation,
  useRemoveBookSourceMutation,
  useResyncBookSourceMutation,
} from "@api";
import type { BookSource } from "@api";

import { sourceKind, sourceName, sourceState, stepsOf } from "./bookState";
import { BOOK, fill, plural } from "./copy";
import { errorMessage } from "./hooks";
import { when } from "../../pages/AssistantHome/dates";
import { InlineConfirm, ListRow, ListRows } from "../../pages/AssistantHome/ui/List";

const STATE_TEXT = {
  ready: BOOK.sources.status.ready,
  reading: BOOK.sources.status.reading,
  paused: BOOK.sources.status.paused,
  failed: BOOK.sources.status.failed,
  review: BOOK.sources.status.review,
  archived: BOOK.sources.status.archived,
} as const;

const STEP_STATE_TEXT = {
  done: BOOK.steps.done,
  now: BOOK.steps.now,
  next: BOOK.steps.next,
  paused: BOOK.steps.pausedAt,
} as const;

/**
 * One source (K12, K3): its kind, status, when it was last synced, how many passages it made, and
 * Re-sync, Archive and Remove. While it is read, the four plain steps show where it is, in words
 * as well as a mark. A failure says why and offers Retry. A shared source is read-only: it is
 * managed where it belongs.
 */
const SourceRow: React.FC<{ botId: string; source: BookSource; canEdit: boolean }> = ({
  botId,
  source,
  canEdit,
}) => {
  const [confirm, setConfirm] = useState<"archive" | "remove" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resync, resyncing] = useResyncBookSourceMutation();
  const [archive] = useArchiveBookSourceMutation();
  const [remove] = useRemoveBookSourceMutation();
  const state = sourceState(source);
  const name = sourceName(source);
  const steps = state === "reading" || state === "paused" ? stepsOf(source) : [];

  const run = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
    } catch (failure) {
      setError(errorMessage(failure) ?? BOOK.sources.actionFailed);
    } finally {
      setConfirm(null);
    }
  };

  const retry = () =>
    run(
      () => resync({ id: botId, documentId: source.id }).unwrap(),
      fill(BOOK.sources.resyncStarted, { name }),
    );

  const meta = [
    BOOK.sources.type[sourceKind(source)],
    source.lastSyncedAt
      ? fill(BOOK.sources.lastSynced, { when: when(source.lastSyncedAt) })
      : BOOK.sources.neverSynced,
    plural(source.chunks, BOOK.sources.chunks),
  ].join(" · ");

  return (
    <ListRow
      title={name}
      meta={meta}
      badge={
        <>
          <span
            className={`ally-badge ally-kb__badge ally-kb__badge--source-${state}`}
            data-testid={`source-state-${source.id}`}
          >
            {STATE_TEXT[state]}
          </span>
          {source.shared && (
            <span className="ally-badge ally-kb__badge ally-kb__badge--shared">
              {BOOK.sources.shared}
            </span>
          )}
        </>
      }
      actions={
        canEdit && !confirm ? (
          <>
            {state === "failed" && source.actions.resync && (
              <Button
                variant="primary"
                type="button"
                disabled={resyncing.isLoading}
                aria-label={fill(BOOK.sources.retryLabel, { name })}
                onClick={() => void retry()}
              >
                {BOOK.sources.retry}
              </Button>
            )}
            {source.actions.resync && state !== "failed" && (
              <span className="ally-kb__with-help">
                <Button
                  variant="secondary"
                  type="button"
                  disabled={resyncing.isLoading || state === "reading"}
                  aria-label={fill(BOOK.sources.resyncLabel, { name })}
                  onClick={() => void retry()}
                >
                  {BOOK.sources.resync}
                </Button>
                <HelpPopover>{BOOK.sources.resyncHelp}</HelpPopover>
              </span>
            )}
            {source.actions.archive && (
              <span className="ally-kb__with-help">
                <Button
                  variant="ghost"
                  type="button"
                  aria-label={fill(BOOK.sources.archiveLabel, { name })}
                  onClick={() => setConfirm("archive")}
                >
                  {BOOK.sources.archive}
                </Button>
                <HelpPopover>{BOOK.sources.archiveHelp}</HelpPopover>
              </span>
            )}
            {source.actions.remove && (
              <Button
                variant="ghost"
                type="button"
                aria-label={fill(BOOK.sources.removeLabel, { name })}
                onClick={() => setConfirm("remove")}
              >
                {BOOK.sources.remove}
              </Button>
            )}
          </>
        ) : null
      }
    >
      {source.shared && (
        <span className="ds-type-body-compact text-ds-muted">{BOOK.sources.sharedNote}</span>
      )}

      {steps.length > 0 && (
        <ol
          className="ds-type-body-compact ally-kb__steps"
          aria-label={fill(BOOK.steps.label, { name })}
        >
          {steps.map(step => (
            <li
              key={step.key}
              className={`ally-kb__step ally-kb__step--${step.state}`}
              aria-current={step.state === "now" || step.state === "paused" ? "step" : undefined}
            >
              <span className="ally-kb__step-mark" aria-hidden="true">
                {step.state === "done"
                  ? "✓"
                  : step.state === "next"
                    ? "○"
                    : step.state === "paused"
                      ? "‖"
                      : "●"}
              </span>
              {step.label}
              <span className="sr-only">: {STEP_STATE_TEXT[step.state]}</span>
            </li>
          ))}
        </ol>
      )}

      {state === "paused" && (
        <p className="ds-type-body-compact text-ds-muted" data-testid="source-paused">
          {source.statusMessage}
        </p>
      )}
      {state === "failed" && (
        <p
          className="ally-error-gap ds-type-caption text-ds-danger"
          role="alert"
          data-testid="source-failed"
        >
          {source.statusMessage?.trim() || fill(BOOK.sources.failedGeneric, { name })}
        </p>
      )}

      {confirm === "archive" && (
        <InlineConfirm
          question={fill(BOOK.sources.archiveQuestion, { name })}
          confirmLabel={BOOK.sources.archiveConfirm}
          cancelLabel={BOOK.sources.keep}
          onConfirm={() =>
            void run(
              () => archive({ id: botId, documentId: source.id }).unwrap(),
              fill(BOOK.sources.archived, { name }),
            )
          }
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === "remove" && (
        <InlineConfirm
          question={fill(BOOK.sources.removeQuestion, { name })}
          confirmLabel={BOOK.sources.removeConfirm}
          cancelLabel={BOOK.sources.keep}
          onConfirm={() =>
            void run(
              () => remove({ id: botId, documentId: source.id }).unwrap(),
              fill(BOOK.sources.removed, { name }),
            )
          }
          onCancel={() => setConfirm(null)}
        />
      )}
      {message && (
        <span className="ds-type-body-compact text-ds-muted" role="status">
          {message}
        </span>
      )}
      {error && (
        <span className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </span>
      )}
    </ListRow>
  );
};

/** One list of everything the author has added (K12), replacing crawled pages and documents. */
export const SourcesList: React.FC<{
  botId: string;
  sources: BookSource[];
  canEdit: boolean;
}> = ({ botId, sources, canEdit }) => {
  if (!sources.length)
    return <p className="ds-type-body-compact text-ds-muted">{BOOK.sources.empty}</p>;
  return (
    <ListRows label={BOOK.sources.label} testId="sources-list">
      {sources.map(source => (
        <SourceRow key={source.id} botId={botId} source={source} canEdit={canEdit} />
      ))}
    </ListRows>
  );
};
