import { useMemo } from "react";

import { ColumnChart, pointsFromRows } from "@ally-ui-mono/design-system/charts";
import { useGetBugHunterV2MetricsQuery } from "@api";

import {
  buildDiagnosisBars,
  buildFixBars,
  buildNeedsYouBars,
  buildSourceOutcomes,
  buildWeeklyCost,
  buildWeeklyOutcomes,
  DIAGNOSIS_SCALE,
  diagnosisJudged,
  diagnosisRightRate,
  FIX_SCALE,
  formatDays,
  formatMinutes,
  formatPct,
  formatSeconds,
  formatUsd,
  NEEDS_YOU_SCALE,
  OUTCOME_LABELS,
  OUTCOME_SCALE,
  prMergeRate,
} from "../bugAgentChart";
import {
  CHART_HEIGHT,
  ChartCard,
  KpiTile,
  ScrollableChart,
  buildSource,
  hBarProps,
  integerTickValues,
  single,
  stackedBarProps,
  timeBarProps,
} from "../chartKit";

const sinceLabel = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "the start";

/**
 * Analytics → Bug Agent: is Bug Hunter v2 worth running? Outcomes, how often a person
 * agrees with it, how fast it answers staff reports, what waits on people, what it costs.
 *
 * All-time and v2 only (`bughunter.*`): the retired v1 engine's findings would turn every
 * trend into a story about the switch. No page-level pickers, for the same reason the
 * Product management tab has none: a few dozen bugs a week, so a range would mostly hide
 * history.
 */
export const BugAgentTab = () => {
  const { data, isLoading, isError, refetch } = useGetBugHunterV2MetricsQuery();
  const loading = isLoading && !data;

  const weekly = useMemo(() => buildWeeklyOutcomes(data?.weeks ?? []), [data]);
  const bySource = useMemo(() => buildSourceOutcomes(data?.sources ?? []), [data]);
  const diagnosis = useMemo(() => (data ? buildDiagnosisBars(data.verdicts) : []), [data]);
  const fix = useMemo(() => (data ? buildFixBars(data.verdicts) : []), [data]);
  const needsYou = useMemo(() => (data ? buildNeedsYouBars(data.needsYou) : []), [data]);
  const cost = useMemo(() => buildWeeklyCost(data?.weeks ?? []), [data]);

  const source = buildSource({
    derivation: "Bug Hunter's own queue, reports and verdicts (bughunter schema); v1 left out",
    window: `all time, since ${sinceLabel(data?.since)}`,
    asOf: data
      ? new Date(data.computedAt).toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : undefined,
  });
  const common = { loading, error: isError, onRetry: refetch, source };

  const totals = data?.totals;
  const prs = data?.prs;
  const staff = data?.staffReports;
  const maxBucket = Math.max(0, ...needsYou.map(b => b.value));
  const maxVerdict = Math.max(0, ...diagnosis.map(b => b.value), ...fix.map(b => b.value));

  return (
    <div className="flex flex-col gap-6" data-testid="bug-agent-tab">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label="Fixes merged"
          chartId="AAQ-256"
          description="Bugs whose fix a person merged (released ones included)."
          value={totals ? totals.fixMerged.toLocaleString() : "—"}
          n={totals?.checked}
          nUnit="bugs checked"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Pull requests merged"
          chartId="AAQ-257"
          description="Of the PRs a person decided on, the share merged. Open PRs are left out."
          value={prs ? formatPct(prMergeRate(prs)) : "—"}
          n={prs ? prs.merged + prs.closedUnmerged : undefined}
          nUnit="decided PRs"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Diagnosis right"
          chartId="AAQ-258"
          description="Of the diagnoses people (or a PR outcome) marked right or wrong, the share right. Not-a-bug and AI verdicts are left out."
          value={data ? formatPct(diagnosisRightRate(data.verdicts)) : "—"}
          n={data ? diagnosisJudged(data.verdicts) : undefined}
          nUnit="verdicts"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Staff report → first result"
          chartId="AAQ-259"
          description="Median time from a staff bug report to Bug Hunter's report or PR."
          value={formatMinutes(staff?.medianResultMinutes ?? null)}
          n={staff?.count}
          nUnit="staff reports"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Staff report → work starts"
          chartId="AAQ-260"
          description="Median time from a staff bug report to Bug Hunter picking it up."
          value={formatSeconds(staff?.medianStartSeconds ?? null)}
          n={staff?.count}
          nUnit="staff reports"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Oldest waiting on a person"
          chartId="AAQ-261"
          description="How long the oldest bug in Needs you has waited for a decision."
          value={data?.needsYou.count ? formatDays(data.needsYou.oldestDays) : "None waiting"}
          n={data?.needsYou.count}
          nUnit="waiting"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Verdicts by the AI reviewer"
          chartId="AAQ-271"
          description="Applied on their own (a confident 'correct', no patch, nothing sensitive). Drafts wait for a person on the report."
          value={data?.ai ? data.ai.applied.toLocaleString() : "—"}
          n={data?.ai?.draftsWaiting}
          nUnit="drafts waiting"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Cost per merged fix"
          chartId="AAQ-262"
          description="All Bug Hunter spend so far, divided by fixes merged."
          value={formatUsd(data?.cost.perFixUsd ?? null)}
          n={data?.cost.runs}
          nUnit="runs"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
        <KpiTile
          label="Spend so far"
          chartId="AAQ-263"
          description="Model spend recorded on every Bug Hunter report."
          value={formatUsd(data?.cost.totalUsd ?? null)}
          n={data?.cost.runs}
          nUnit="runs"
          loading={loading}
          error={isError}
          onRetry={refetch}
        />
      </div>

      <ChartCard
        title="Bugs taken in each week, by where they stand now"
        caption={`Each bar is the bugs Bug Hunter took in that week (IST, Monday start), split by status today. "${OUTCOME_LABELS.closedByBugHunter}" needed no person.`}
        {...common}
        empty={weekly.length === 0}
        emptyText="Bug Hunter has not taken in any bugs yet"
        wide
        chartId="AAQ-264"
      >
        <ScrollableChart data={weekly} on="key">
          <ColumnChart
            {...stackedBarProps({ leftTitle: "Bugs", colorScale: OUTCOME_SCALE })}
            data={pointsFromRows(weekly)}
          />
        </ScrollableChart>
      </ChartCard>

      <ChartCard
        title="Where bugs come from, and how they end"
        caption="All-time bugs from each source, split by status today."
        {...common}
        empty={bySource.length === 0}
        emptyText="Bug Hunter has not taken in any bugs yet"
        wide
        chartId="AAQ-265"
      >
        <ColumnChart
          {...stackedBarProps({ leftTitle: "Bugs", colorScale: OUTCOME_SCALE })}
          data={pointsFromRows(bySource)}
        />
      </ChartCard>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ChartCard
          title="Was the diagnosis right?"
          caption="A person's latest verdict on each report. Simulated and retracted verdicts are left out."
          {...common}
          empty={!data?.verdicts.judged}
          emptyText="No report has a verdict yet"
          height={CHART_HEIGHT}
          chartId="AAQ-266"
        >
          <ColumnChart
            {...hBarProps({
              bottomTitle: "Verdicts",
              colorScale: DIAGNOSIS_SCALE,
              valueTicks: integerTickValues(maxVerdict),
            })}
            data={pointsFromRows(diagnosis)}
          />
        </ChartCard>
        <ChartCard
          title="Did the fix work?"
          caption="The same verdicts, on the fix Bug Hunter proposed."
          {...common}
          empty={!data?.verdicts.judged}
          emptyText="No report has a verdict yet"
          height={CHART_HEIGHT}
          chartId="AAQ-267"
        >
          <ColumnChart
            {...hBarProps({
              bottomTitle: "Verdicts",
              colorScale: FIX_SCALE,
              valueTicks: integerTickValues(maxVerdict),
            })}
            data={pointsFromRows(fix)}
          />
        </ChartCard>
        <ChartCard
          title="How long bugs have waited on a person"
          caption="Bugs in Needs you now, by time since Bug Hunter handed them over."
          {...common}
          empty={!data?.needsYou.count}
          emptyText="Nothing is waiting on a person"
          height={CHART_HEIGHT}
          chartId="AAQ-268"
        >
          <ColumnChart
            {...hBarProps({
              bottomTitle: "Bugs",
              colorScale: NEEDS_YOU_SCALE,
              valueTicks: integerTickValues(maxBucket),
            })}
            data={pointsFromRows(needsYou)}
          />
        </ChartCard>
        <ChartCard
          title="Spend per week"
          caption="Model spend recorded on Bug Hunter's reports, by the week each report was written."
          {...common}
          empty={cost.length === 0}
          emptyText="No spend recorded yet"
          height={CHART_HEIGHT}
          chartId="AAQ-269"
        >
          <ScrollableChart data={cost} on="key">
            <ColumnChart
              {...timeBarProps({ leftTitle: "USD", colorScale: single("Spend") })}
              data={pointsFromRows(cost)}
            />
          </ScrollableChart>
        </ChartCard>
      </div>

      <ChartCard
        title="Staff bug reports"
        caption="Every bug staff filed from Report a problem: how soon Bug Hunter started, and how soon its report or PR appeared."
        {...common}
        empty={!staff?.count}
        emptyText="No staff bug reports yet"
        wide
        chartId="AAQ-270"
      >
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-sm" data-testid="bug-agent-staff-table">
            <thead className="sticky top-0 bg-white text-typography-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Bug</th>
                <th className="py-2 pr-4 font-medium">Work started after</th>
                <th className="py-2 pr-4 font-medium">First result after</th>
                <th className="py-2 pr-4 font-medium">Pull request</th>
                <th className="py-2 font-medium">Where it stands</th>
              </tr>
            </thead>
            <tbody>
              {staff?.items.map(item => (
                <tr key={item.id} className="border-t border-border-light">
                  <td className="py-2 pr-4">#{item.id}</td>
                  <td className="py-2 pr-4">
                    {item.startSeconds == null ? "Not started" : formatSeconds(item.startSeconds)}
                  </td>
                  <td className="py-2 pr-4">
                    {item.resultMinutes == null ? "—" : formatMinutes(item.resultMinutes)}
                  </td>
                  <td className="py-2 pr-4">{item.prNumber ? `#${item.prNumber}` : "—"}</td>
                  <td className="py-2">{OUTCOME_LABELS[item.outcome]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      <p className="text-xs text-typography-500" data-testid="bug-agent-not-tracked">
        Not measured yet: whether a merged fix stays fixed (no revert, no reopen), whether the
        production error behind a bug stops once its fix ships, and bugs Bug Hunter missed that
        people found later.
      </p>
    </div>
  );
};
