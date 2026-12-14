import React, { useEffect, useState } from "react";

import { useGetRoleplayLabRunQuery, type RoleplayLabRunDetail } from "@api";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CommentableTranscript } from "./CommentableTranscript";
import { FeedbackForm } from "./FeedbackForm";
import { ActivityPanel, ReportPanel } from "./LabPanels";
import { LineRatingControls, RunRatingsProvider } from "./LineRating";

/** How often to look for a just-ended session's log, and for how long. */
export const LOG_POLL_MS = 2_000;
export const LOG_WAIT_MS = 60_000;

/**
 * A run's saved log: the conversation, open for comments and for rating each line (real or not,
 * and the counselor's behaviours), beside what each agent did and the report.
 */
export const RunLog: React.FC<{ run: RoleplayLabRunDetail; youLabel: string }> = ({
  run,
  youLabel,
}) => (
  <RunRatingsProvider runRef={run.ref} roleplayCode={run.roleplayCode}>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-2 lg:h-[75dvh]">
      <CommentableTranscript
        runRef={run.ref}
        lines={run.transcript}
        comments={run.comments ?? []}
        youLabel={youLabel}
        className="lg:col-span-2 lg:row-span-2"
        lineExtra={line => <LineRatingControls line={line} />}
      />
      <ActivityPanel entries={run.activity} />
      <ReportPanel report={run.report} />
    </div>
  </RunRatingsProvider>
);

/** Every piece of overall feedback on a run, oldest first. */
export const FeedbackList: React.FC<{ run: RoleplayLabRunDetail }> = ({ run }) => {
  const t = en.roleplayLab.run;
  if (run.feedback.length === 0) {
    return <p className="text-sm text-typography-500">{t.feedbackEmpty}</p>;
  }
  return (
    <ol className="flex flex-col gap-3">
      {run.feedback.map(item => (
        <li key={item.id} className="rounded-lg border border-border-light p-3">
          <p className="text-xs text-typography-500">
            {t.feedbackBy(
              item.by?.name ?? en.roleplayLab.runs.formerUser,
              formatDateTime(item.createdAt),
            )}
            {item.rating !== null && (
              <span className="text-typography-900"> · {t.ratingValue(item.rating)}</span>
            )}
          </p>
          {item.whatWorked && (
            <p className="pt-1 text-sm text-typography-900">
              <span className="text-xs text-green-700">{en.roleplayLab.whatWorked}: </span>
              {item.whatWorked}
            </p>
          )}
          {item.whatToChange && (
            <p className="pt-1 text-sm text-typography-900">
              <span className="text-xs text-amber-700">{en.roleplayLab.whatToChange}: </span>
              {item.whatToChange}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
};

/**
 * Right after a session: the overall feedback form, then the saved conversation to comment on.
 * The worker sends the log as the session ends, so this looks for it every couple of seconds for
 * up to a minute, showing `livePanels` (what the session showed) until it arrives, or for good if
 * it never does.
 */
export const SessionReview: React.FC<{ runRef: string; livePanels: React.ReactNode }> = ({
  runRef,
  livePanels,
}) => {
  const c = en.roleplayLab.comments;
  const [gaveUp, setGaveUp] = useState(false);
  const [saved, setSaved] = useState(false);
  const { data: run } = useGetRoleplayLabRunQuery(runRef, {
    pollingInterval: saved || gaveUp ? 0 : LOG_POLL_MS,
  });
  const hasLog = run?.hasLog === true;
  useEffect(() => {
    if (hasLog) setSaved(true);
  }, [hasLog]);
  useEffect(() => {
    if (hasLog) return undefined;
    const timer = window.setTimeout(() => setGaveUp(true), LOG_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [hasLog]);

  return (
    <>
      <FeedbackForm key={runRef} runRef={runRef} />
      {hasLog && run ? (
        <RunLog run={run} youLabel={en.roleplayLab.you} />
      ) : (
        <>
          <p role="status" className="text-sm text-typography-500">
            {gaveUp ? c.notSaved : c.waiting}
          </p>
          {livePanels}
        </>
      )}
    </>
  );
};
