import React from "react";

import { useGetPmAgentRunsQuery } from "@api";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

import { copy } from "./copy";
import { absoluteTime, relativeTime } from "./format";

const r = copy.recentRuns;

/**
 * Each recent run in plain words: what the lanes proposed, what each filter dropped and why, so
 * a run that "found nothing" explains itself and nobody clicks Run now again to find out.
 */
export const RecentRuns: React.FC = () => {
  const { data, isLoading, isError } = useGetPmAgentRunsQuery({ limit: 10 });
  if (isLoading) return <SkeletonText paragraph lineCount={3} />;
  if (isError || !data) return null;
  return (
    <section aria-label={r.title} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-typography-800">{r.title}</h3>
      {data.runs.length === 0 ? (
        <p className="text-sm text-typography-600">{r.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.runs.map(run => (
            <li
              key={run.id}
              className="flex flex-col gap-1 rounded border border-neutral-500 p-3 text-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-typography-900">
                  {r.trigger[String(run.trigger)] ?? "Run"}
                  {run.cardsCreated ? ` · ${r.cards(run.cardsCreated)}` : ""}
                </span>
                {run.startedAt && (
                  <span className="text-xs text-typography-600" title={absoluteTime(run.startedAt)}>
                    {relativeTime(run.startedAt)}
                  </span>
                )}
              </div>
              <p className="text-typography-800">
                {run.funnel?.summary || run.stopReasonText || run.status}
              </p>
              {run.funnel && run.funnel.lanes.length > 0 && (
                <p className="text-xs text-typography-600">
                  {run.funnel.lanes.map(l => r.lane(l.lane, l.candidates)).join(" · ")}
                </p>
              )}
              {run.funnel && run.funnel.dropped.length > 0 && (
                <ul
                  aria-label={r.droppedTitle}
                  className="list-disc pl-5 text-xs text-typography-700"
                >
                  {run.funnel.dropped.map(d => (
                    <li key={d.reason}>
                      {d.reason} ({d.count})
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
