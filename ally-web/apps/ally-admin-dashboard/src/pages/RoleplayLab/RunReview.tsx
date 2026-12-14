import React, { useMemo } from "react";

import type { RoleplayLabRunDetail } from "@api";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CommentableTranscript } from "./CommentableTranscript";
import { ActivityPanel, ReportPanel } from "./LabPanels";
import { coachNotes, quotesForBehaviours, reportView } from "./labProtocol";
import { LineRatingControls, RunRatingsProvider } from "./LineRating";

/** How often to look for a just-ended session's log, and for how long. */
export const LOG_POLL_MS = 2_000;
export const LOG_WAIT_MS = 60_000;

/**
 * A run's saved log: the conversation, open for comments, for rating each line (real or not, and
 * the counselor's behaviours) and with the coach's notes at the turns they were given, beside what
 * each agent did and the report.
 */
export const RunLog: React.FC<{ run: RoleplayLabRunDetail; youLabel: string }> = ({
  run,
  youLabel,
}) => {
  const notes = useMemo(() => coachNotes(run.activity), [run.activity]);
  const quotes = useMemo(
    () =>
      quotesForBehaviours(
        run.activity,
        reportView(run.report).focus.flatMap(skill => skill.shown),
      ),
    [run.activity, run.report],
  );
  return (
    <RunRatingsProvider runRef={run.ref} roleplayCode={run.roleplayCode}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-2 lg:h-[75dvh]">
        <CommentableTranscript
          runRef={run.ref}
          lines={run.transcript}
          comments={run.comments ?? []}
          coachNotes={notes}
          youLabel={youLabel}
          className="lg:col-span-2 lg:row-span-2"
          lineExtra={line => <LineRatingControls line={line} />}
        />
        <ActivityPanel entries={run.activity} />
        <ReportPanel report={run.report} quotes={quotes} />
      </div>
    </RunRatingsProvider>
  );
};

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
