import React from "react";

import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import type { StrategyTargetDimension, StrategyTargetsSummary } from "@types";

import { InfoTip } from "../../../../../components/ally-guide/InfoTip";
import { copy } from "../../copy";
import { shortDate } from "../../format";

const t = copy.targets;

const LABELS: Partial<Record<StrategyTargetDimension, Record<string, string>>> = {
  orgType: t.orgType,
  region: t.region,
  trainsCounsellors: t.trains,
};

const SegmentList: React.FC<{
  title: string;
  dimension: StrategyTargetDimension;
  rows: Array<{ key: string; count: number }>;
}> = ({ title, dimension, rows }) => {
  const max = Math.max(1, ...rows.map(r => r.count));
  const id = `strategy-targets-${dimension}`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h4 id={id} className="m-0 text-sm font-semibold text-typography-900">
        {title}
      </h4>
      <ul aria-labelledby={id} className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map(row => {
          const label = LABELS[dimension]?.[row.key] ?? row.key;
          return (
            <li key={row.key} className="flex flex-col gap-0.5 text-sm">
              <span className="flex justify-between gap-2 text-typography-800">
                <span className="truncate">{label}</span>
                <span className="tabular-nums text-typography-600">
                  {row.count.toLocaleString()}
                </span>
              </span>
              <span aria-hidden="true" className="block h-1.5 w-full rounded bg-neutral-100">
                <span
                  className="block h-full rounded bg-primary-500"
                  style={{ width: `${Math.round((row.count / max) * 100)}%` }}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * What is on the list (api.md `GET /targets/summary`): the totals, the target run under way, the
 * last upload, how the last run ended when it stopped early, and the segments the sorter found.
 */
export const TargetsSummaryPanel: React.FC<{ summary: StrategyTargetsSummary }> = ({ summary }) => {
  const { activeRun, lastRun, lastImport, segments } = summary;
  const stopped =
    !activeRun && lastRun && (lastRun.status === "failed" || lastRun.status === "budget")
      ? t.lastRunStopped(
          copy.status.runKind[lastRun.kind] ?? lastRun.kind,
          lastRun.status === "budget" ? t.lastRunBudget : t.lastRunFailed,
        )
      : null;
  const hasSegments = (segments?.orgType?.length ?? 0) > 0;
  return (
    <section aria-labelledby="strategy-targets-summary" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p id="strategy-targets-summary" className="m-0 text-sm font-medium text-typography-900">
          {t.totals(summary.total, summary.sorted, summary.researched)}
        </p>
        {activeRun && (
          <InlineLoading
            description={
              activeRun.status === "pending"
                ? `${t.run[activeRun.kind] ?? activeRun.kind}: ${t.runWaiting.toLowerCase()}`
                : (t.run[activeRun.kind] ?? activeRun.kind)
            }
          />
        )}
        {stopped && <p className="m-0 text-sm text-typography-700">{stopped}</p>}
        {lastImport && (
          <p className="m-0 text-xs text-typography-600">
            {t.lastImport(
              lastImport.fileName,
              shortDate(lastImport.createdAt),
              lastImport.addedCount,
              lastImport.mergedCount,
              lastImport.skippedCount,
            )}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1">
          <h3 className="m-0 text-base font-semibold text-typography-900">{t.segments}</h3>
          <InfoTip label={t.segmentsTip} ariaLabel="About segments" />
        </div>
        {hasSegments ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <SegmentList title={t.byType} dimension="orgType" rows={segments.orgType} />
            <SegmentList title={t.byRegion} dimension="region" rows={segments.region ?? []} />
            <SegmentList
              title={t.byTrains}
              dimension="trainsCounsellors"
              rows={segments.trainsCounsellors ?? []}
            />
          </div>
        ) : (
          <p className="m-0 text-sm text-typography-600">{t.noSegments}</p>
        )}
      </div>
    </section>
  );
};
