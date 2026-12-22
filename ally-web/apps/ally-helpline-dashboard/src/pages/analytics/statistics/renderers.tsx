import {
  ComponentType,
  Fragment,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { LineChart } from "@carbon/charts-react";
import { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { useGetStatisticsChartQuery } from "@api";
import type {
  ActivationData,
  LearnerCoursesData,
  ModuleFunnelData,
  ModuleTimeData,
  RoleplayAttemptsData,
  NewCharacterData,
  BehavioursAgainstGroupData,
  CohortsData,
  CourseLearnersData,
  LearnerChangeData,
  LearnersAcrossModulesData,
  ModuleDifficultyData,
  RoleplayTableData,
  ScoreSpreadData,
  SessionsWaitingData,
  SkillGridData,
  HelpfulBehavioursData,
  UnhelpfulTrendData,
  ScoreByAttemptData,
  SkillTrendData,
  TimeToFinishData,
  CoursePerformanceData,
  MeasuresData,
  AttentionLearnersData,
  CourseFunnelData,
  CourseRankingData,
  CourseTableData,
  CoursesInUseData,
  HeadlineNumbersData,
  ItemFormatData,
  LearnerStatusCountsData,
  LearnerTrendData,
  MostUsedSimulationsData,
  PracticeHeatmapData,
  QuizPassData,
  RegularityData,
  OrganizationMetricsRange,
  RatingsData,
  ReviewCoverageData,
  ScenarioScoresData,
  ScoreDistributionData,
  SessionLengthData,
  SkillChangeData,
  StatisticsChartEntry,
  TopLearnersData,
  UsageOverTimeData,
} from "@types";

import { PALETTE, lineOpts } from "../chartKit";
import { LearnerTable } from "./LearnerTable";
import { useOpenChart, useShowFor } from "./navigation";
import { StatCard } from "./StatCard";
import { STATUS_ORDER, STATUS_STYLE } from "./statusStyle";

/**
 * One renderer per live library chart id (`TSQ-###`, defined in ally-be
 * `tenant-chart-library.constants.ts`). Two kinds:
 *
 * - `data`: the chart endpoint supplies `data`. The host wraps it in a card
 *   (the question as the heading, then `takeaway`) and owns loading, error and
 *   retry. `bare` renderers draw their own surface (the headline tiles).
 * - `self`: the component fetches for itself (the two tables page through
 *   their rows), inside its own card.
 *
 * An id offered by the backend with no renderer here is not shown.
 */

/** A chart reduced to what a pinned card shows. */
export interface PinSummary {
  /** What the number is ("Active learners"). */
  label: string;
  /** The number, already written. */
  value: string;
  caption?: string | null;
  change?: { text: string; tone: "good" | "bad" | "same" } | null;
  /** Recent values for a small trend line. */
  series?: number[];
}

export interface DataRendererProps<T> {
  entry: StatisticsChartEntry;
  data: T;
  /** True when the backend says the sample is small: prefer counts to shares. */
  sparse: boolean;
  /** The period chosen at the top of the tab, for a chart that says which it counts. */
  range?: OrganizationMetricsRange;
}

export interface SelfRendererProps {
  entry: StatisticsChartEntry;
  range: OrganizationMetricsRange;
}

// The data type differs per chart, so the registry holds them loosely; each
// component types its own `data`.

type AnyDataRendererProps = DataRendererProps<any>;

export type ChartRenderer =
  | {
      kind: "data";
      Component: ComponentType<AnyDataRendererProps>;
      /** Draws its own surface instead of sitting in a card. */
      bare?: boolean;
      /** One sentence that says what the data shows. Null when there is nothing to say. */

      takeaway?: (data: any, t: TFunction) => string | null;
      /**
       * How the chart is drawn as a pinned card on For you: one number, a note and,
       * where the chart has something to compare with, the change. Absent: the chart
       * cannot be pinned.
       */
      pin?: (data: any, t: TFunction) => PinSummary | null;
    }
  | { kind: "self"; Component: ComponentType<SelfRendererProps> };

/** What the dashboard knows that a card might link to. */
export const DashboardContext = createContext<{ learnerTableOnPage: boolean }>({
  learnerTableOnPage: false,
});

const scrollToLearnerTable = () =>
  document
    .querySelector('[data-testid="statistics-card-TSQ-009"]')
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

/** Scenario titles can run to a full sentence; keep them short inside another sentence. */
const shorten = (text: string, max = 40): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const fmtDays = (days: number | null, t: TFunction): string => {
  if (days == null) return "—";
  if (days <= 0) return t("organizationMetrics.learnerUsage.today");
  return t("organizationMetrics.learnerUsage.daysAgo", { count: days });
};

const StatusChip = ({ status }: { status: keyof typeof STATUS_STYLE }) => {
  const { t } = useTranslation();
  const style = STATUS_STYLE[status];
  return (
    <span
      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{ background: style.chipBg, color: style.chipFg }}
    >
      {t(style.labelKey)}
    </span>
  );
};

// ── TSQ-001 Headline numbers ───────────────────────────────────

const HeadlineNumbers = ({ data, range }: DataRendererProps<HeadlineNumbersData>) => {
  const { t } = useTranslation();
  // "Active" depends on the period: say which, so it is not read as "active now".
  const period = range ? ` · ${t(`organizationMetrics.ranges.${range}`)}` : "";
  const activeShare =
    data.totalRegisteredLearners > 0
      ? Math.round((data.activeUsers / data.totalRegisteredLearners) * 100)
      : null;

  /** "4 more than the previous period", coloured, or null when there is nothing to compare. */
  const change = (now: number, before: number | undefined) => {
    if (before === undefined) return null;
    const diff = now - before;
    if (diff === 0) return { text: t("statisticsLibrary.headline.changeSame"), tone: "same" };
    return diff > 0
      ? { text: t("statisticsLibrary.headline.changeUp", { count: diff }), tone: "up" }
      : { text: t("statisticsLibrary.headline.changeDown", { count: -diff }), tone: "down" };
  };

  const tiles: Array<{
    key: string;
    label: string;
    value: string;
    unit?: string;
    note: string;
    change?: { text: string; tone: string } | null;
  }> = [
    {
      key: "active",
      label: `${t("statisticsLibrary.headline.activeLearners")}${period}`,
      value: data.activeUsers.toLocaleString(),
      change: change(data.activeUsers, data.previous?.activeUsers),
      note:
        activeShare === null
          ? t("statisticsLibrary.headline.noLearners")
          : t("statisticsLibrary.headline.activeShare", { percent: activeShare }),
    },
    {
      key: "registered",
      label: t("statisticsLibrary.headline.registeredLearners"),
      value: data.totalRegisteredLearners.toLocaleString(),
      note: t("statisticsLibrary.headline.joined", { count: data.newLearnersOnboarded }),
    },
    {
      key: "simulations",
      label: `${t("statisticsLibrary.headline.simulationsCompleted")}${period}`,
      value: data.simulationsCompleted.toLocaleString(),
      change: change(data.simulationsCompleted, data.previous?.simulationsCompleted),
      note:
        data.avgSessionsPerActiveLearner === null
          ? t("organizationMetrics.states.notEnoughData")
          : t("statisticsLibrary.headline.perActiveLearner", {
              count: data.avgSessionsPerActiveLearner,
            }),
    },
    {
      key: "practice",
      label: t("statisticsLibrary.headline.practiceTime"),
      value:
        data.avgPracticeMinutesPerLearner === null
          ? "—"
          : Math.round(data.avgPracticeMinutesPerLearner).toLocaleString(),
      unit:
        data.avgPracticeMinutesPerLearner === null
          ? undefined
          : t("statisticsLibrary.minutesShort"),
      note: t("statisticsLibrary.headline.practiceNote"),
    },
  ];

  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      data-testid="statistics-headline-numbers"
    >
      {tiles.map(tile => (
        <div
          key={tile.key}
          className="flex flex-col gap-1.5 rounded-xl border border-[#e3ded2] bg-white px-5 py-4"
          data-testid={`statistics-headline-${tile.key}`}
        >
          <p className="text-sm text-typography-600">{tile.label}</p>
          <p className="font-secondary text-4xl font-semibold leading-tight text-typography-900">
            {tile.value}
            {tile.unit && (
              <span className="ml-1 text-sm font-normal text-typography-600">{tile.unit}</span>
            )}
          </p>
          {tile.change && (
            <p
              className="text-sm font-medium"
              style={{
                color:
                  tile.change.tone === "up"
                    ? "#1e6b3a"
                    : tile.change.tone === "down"
                      ? "#8a3a08"
                      : "#5a554b",
              }}
              data-testid={`statistics-headline-${tile.key}-change`}
            >
              {tile.change.text}
            </p>
          )}
          <p className="text-sm text-typography-600">{tile.note}</p>
        </div>
      ))}
    </div>
  );
};

// ── TSQ-007 Learner status ─────────────────────────────────────

const LearnerStatus = ({ data }: DataRendererProps<LearnerStatusCountsData>) => {
  const { t } = useTranslation();
  const openChart = useOpenChart();
  const { learnerTableOnPage } = useContext(DashboardContext);
  // The learner table, narrowed to some statuses: on this tab if it is here, else on its own.
  const seeLearners = (statuses: string[]) =>
    openChart
      ? openChart({ chartId: "TSQ-009", show: statuses.join(",") })
      : learnerTableOnPage && scrollToLearnerTable();
  const counted = STATUS_ORDER.reduce((n, s) => n + data.counts[s], 0);
  const label = (s: (typeof STATUS_ORDER)[number]) => t(STATUS_STYLE[s].labelKey);

  if (counted === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.status.none")}</p>;
  }

  const quiet = data.counts.dormant + data.counts.never_started;
  return (
    <div className="flex flex-col gap-4" data-testid="statistics-learner-status">
      <div
        className="flex h-7 gap-0.5 overflow-hidden rounded-md"
        role="img"
        aria-label={STATUS_ORDER.map(s => `${label(s)} ${data.counts[s]}`).join(", ")}
      >
        {STATUS_ORDER.filter(s => data.counts[s] > 0).map(s => (
          <div
            key={s}
            style={{
              width: `${(data.counts[s] / counted) * 100}%`,
              background: STATUS_STYLE[s].bar,
            }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        {STATUS_ORDER.map(s => (
          <li key={s}>
            <button
              type="button"
              disabled={data.counts[s] === 0 || (!openChart && !learnerTableOnPage)}
              onClick={() => seeLearners([s])}
              className="flex min-h-11 items-center gap-2 rounded px-1 text-left hover:underline disabled:no-underline"
              aria-label={t("statisticsLibrary.status.seeStatus", {
                status: label(s),
                count: data.counts[s],
              })}
              data-testid={`statistics-status-${s}`}
            >
              <span
                className="inline-block h-3 w-3 rounded-sm"
                style={{ background: STATUS_STYLE[s].bar }}
              />
              {label(s)} <strong className="font-semibold">{data.counts[s]}</strong>
            </button>
          </li>
        ))}
      </ul>
      {data.truncated && (
        <p className="text-xs text-typography-500">
          {t("statisticsLibrary.status.truncated", { count: counted })}
        </p>
      )}
      {(openChart || learnerTableOnPage) && quiet > 0 && (
        <button
          type="button"
          onClick={() => seeLearners(["dormant", "never_started"])}
          className="min-h-11 self-start text-sm font-medium text-[#2a5db0] underline"
          data-testid="statistics-see-learners"
        >
          {t("statisticsLibrary.status.seeLearners", { count: quiet })}
        </button>
      )}
    </div>
  );
};

const learnerStatusTakeaway = (data: LearnerStatusCountsData, t: TFunction) => {
  const counted = STATUS_ORDER.reduce((n, s) => n + data.counts[s], 0);
  if (counted === 0) return null;
  const needNudge = data.counts.at_risk + data.counts.dormant + data.counts.never_started;
  return t("statisticsLibrary.takeaway.status", {
    active: data.counts.active,
    total: counted,
    needNudge,
  });
};

// ── TSQ-008 Top learners ───────────────────────────────────────

const formatHours = (minutes: number): string => `${(minutes / 60).toFixed(1)} h`;

const TopLearners = ({ data }: DataRendererProps<TopLearnersData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.top.none")}</p>;
  }
  const top = data.rows[0].practiceMinutes;
  return (
    <ol className="flex flex-col gap-3" data-testid="statistics-top-learners">
      {data.rows.map((row, index) => (
        <li key={row.id} className="flex items-center gap-3 text-sm">
          <span className="w-4 text-typography-500">{index + 1}</span>
          <span className="flex-[0_0_32%] truncate text-typography-900">{row.name}</span>
          <span className="h-3 flex-1 rounded-md bg-[#efebe0]">
            <span
              className="block h-3 rounded-md bg-[#2a5db0]"
              style={{ width: `${top > 0 ? (row.practiceMinutes / top) * 100 : 0}%` }}
            />
          </span>
          <span className="flex-[0_0_56px] text-right font-semibold text-typography-900">
            {formatHours(row.practiceMinutes)}
          </span>
        </li>
      ))}
    </ol>
  );
};

const topLearnersTakeaway = (data: TopLearnersData, t: TFunction) =>
  data.rows[0]
    ? t("statisticsLibrary.takeaway.top", {
        name: data.rows[0].name,
        hours: (data.rows[0].practiceMinutes / 60).toFixed(1),
      })
    : null;

// ── TSQ-023 Learners who need attention ────────────────────────

const AttentionLearners = ({ data }: DataRendererProps<AttentionLearnersData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.attention.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-2" data-testid="statistics-attention">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-typography-600">
            <th className="py-2 pr-2 font-medium">{t("statisticsLibrary.table.learner")}</th>
            <th className="p-2 font-medium">{t("statisticsLibrary.table.lastPractised")}</th>
            <th className="p-2 font-medium">{t("statisticsLibrary.table.status")}</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map(row => (
            <tr key={row.id} className="border-t border-[#efebe0]">
              <td className="py-3 pr-2 text-typography-900">{row.name}</td>
              <td className="p-2 text-typography-700">{fmtDays(row.daysSinceLastActivity, t)}</td>
              <td className="p-2">
                <StatusChip status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.total > data.rows.length && (
        <p className="text-xs text-typography-500">
          {t("statisticsLibrary.attention.showing", {
            shown: data.rows.length,
            total: data.total,
          })}
        </p>
      )}
    </div>
  );
};

const attentionTakeaway = (data: AttentionLearnersData, t: TFunction) =>
  data.total > 0 ? t("statisticsLibrary.takeaway.attention", { count: data.total }) : null;

// ── TSQ-002 Usage over time ────────────────────────────────────

type UsageMeasure = "activeUsers" | "simulationsCompleted" | "newLearners";

const USAGE_MEASURES: UsageMeasure[] = ["activeUsers", "simulationsCompleted", "newLearners"];

const UsageOverTime = ({ entry, data }: DataRendererProps<UsageOverTimeData>) => {
  const { t } = useTranslation();
  const [measure, setMeasure] = useState<UsageMeasure>("activeUsers");

  const seriesName = t(`statisticsLibrary.usage.measures.${measure}`);
  const rows = useMemo(
    () =>
      data[measure].map(point => ({ group: seriesName, key: point.bucket, value: point.count })),
    [data, measure, seriesName],
  );
  const bucketTitle = t(`organizationMetrics.charts.axis.${data.bucket}`);

  return (
    <div data-testid="statistics-usage-over-time" className="flex flex-col gap-2">
      <label className="flex items-center gap-2 self-end text-sm text-typography-700">
        {t("statisticsLibrary.usage.measure")}
        <select
          className="min-h-9 rounded border border-[#cfc9bb] bg-white px-2 text-sm"
          value={measure}
          onChange={e => setMeasure(e.target.value as UsageMeasure)}
          aria-label={`${entry.question} ${t("statisticsLibrary.usage.measure")}`}
        >
          {USAGE_MEASURES.map(m => (
            <option key={m} value={m}>
              {t(`statisticsLibrary.usage.measures.${m}`)}
            </option>
          ))}
        </select>
      </label>
      <LineChart
        data={rows}
        options={lineOpts({
          leftTitle: seriesName,
          bottomTitle: bucketTitle,
          legend: false,
          colorScale: { [seriesName]: PALETTE.blue },
          // Straight segments: a smoothed curve would draw values between the
          // weeks that were never measured.
          extra: { curve: "curveLinear" },
        })}
      />
    </div>
  );
};

const usageTakeaway = (data: UsageOverTimeData, t: TFunction) => {
  const series = data.activeUsers;
  const peak = series.reduce((best, point) => (point.count > best.count ? point : best), series[0]);
  if (!peak || peak.count === 0) return t("statisticsLibrary.takeaway.usageNone");
  return t("statisticsLibrary.takeaway.usagePeak", { peak: peak.count, bucket: peak.bucket });
};

// ── TSQ-003 Most-used simulations ──────────────────────────────

const MostUsedSimulations = ({ data }: DataRendererProps<MostUsedSimulationsData>) => {
  const { t } = useTranslation();
  const top = data[0]?.sessionCount ?? 0;
  if (data.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.mostUsed.none")}</p>;
  }
  return (
    <ol className="flex flex-col gap-3" data-testid="statistics-most-used">
      {data.map((simulation, index) => (
        <li key={simulation.scenarioId} className="flex items-center gap-3 text-sm">
          <span className="w-4 text-typography-500">{index + 1}</span>
          <span className="flex-[0_0_38%] truncate text-typography-900">{simulation.title}</span>
          <span className="h-3 flex-1 rounded-md bg-[#efebe0]">
            <span
              className="block h-3 rounded-md bg-[#2a5db0]"
              style={{ width: `${top > 0 ? (simulation.sessionCount / top) * 100 : 0}%` }}
            />
          </span>
          <span className="flex-[0_0_72px] text-right text-typography-700">
            {t("organizationMetrics.mostUsedSimulations.sessions", {
              count: simulation.sessionCount,
            })}
          </span>
        </li>
      ))}
    </ol>
  );
};

const mostUsedTakeaway = (data: MostUsedSimulationsData, t: TFunction) =>
  data[0]
    ? t("statisticsLibrary.takeaway.mostUsed", {
        title: shorten(data[0].title),
        count: data[0].sessionCount,
      })
    : null;

// ── TSQ-013 compact table (TSQ-009 is in LearnerTable.tsx) ───────────────────────────

const TABLE_PAGE_SIZE = 5;

const Pager = ({
  offset,
  shown,
  total,
  onChange,
}: {
  offset: number;
  shown: number;
  total: number;
  onChange: (offset: number) => void;
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-typography-600">
      <span>
        {total === 0
          ? ""
          : t("statisticsLibrary.table.showing", {
              from: offset + 1,
              to: offset + shown,
              total,
            })}
      </span>
      <span className="flex gap-2">
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - TABLE_PAGE_SIZE))}
          className="min-h-11 rounded border border-[#cfc9bb] bg-white px-3 text-sm font-medium disabled:opacity-50"
        >
          {t("statisticsLibrary.table.previous")}
        </button>
        <button
          type="button"
          disabled={offset + shown >= total}
          onClick={() => onChange(offset + TABLE_PAGE_SIZE)}
          className="min-h-11 rounded border border-[#cfc9bb] bg-white px-3 text-sm font-medium disabled:opacity-50"
        >
          {t("statisticsLibrary.table.next")}
        </button>
      </span>
    </div>
  );
};

const CourseTable = ({ entry }: SelfRendererProps) => {
  const { t } = useTranslation();
  const openChart = useOpenChart();
  const [offset, setOffset] = useState(0);
  const { data, isFetching, isError, refetch } = useGetStatisticsChartQuery({
    id: entry.id,
    limit: TABLE_PAGE_SIZE,
    offset,
  });
  const table = data?.data as CourseTableData | undefined;

  return (
    <div data-testid="statistics-card-TSQ-013">
      <StatCard
        title={entry.question}
        basis={entry.basis}
        takeaway={
          table ? t("statisticsLibrary.takeaway.courseTable", { count: table.count }) : null
        }
        loading={isFetching && !table}
        error={isError}
        onRetry={refetch}
      >
        {table && (
          <div className="flex flex-col gap-3" data-testid="statistics-course-table">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-typography-600">
                    <th className="py-2 pr-2 font-medium">{t("statisticsLibrary.table.course")}</th>
                    <th className="p-2 font-medium">{t("statisticsLibrary.table.canTake")}</th>
                    <th className="p-2 font-medium">
                      {t("statisticsLibrary.table.notStartedYet")}
                    </th>
                    <th className="p-2 font-medium">{t("statisticsLibrary.table.started")}</th>
                    <th className="p-2 font-medium">
                      {t("statisticsLibrary.table.completedOfAll")}
                    </th>
                    <th className="p-2 font-medium">{t("statisticsLibrary.table.medianDays")}</th>
                    <th className="p-2 font-medium">{t("statisticsLibrary.table.stalled")}</th>
                  </tr>
                </thead>
                <tbody>
                  {table.data.map(row => {
                    const notStarted = Math.max(0, row.learnersAssigned - row.learnersStarted);
                    const donePct =
                      row.learnersAssigned > 0
                        ? Math.round((row.learnersCompleted100 / row.learnersAssigned) * 100)
                        : 0;
                    return (
                      <tr key={row.id} className="border-t border-[#efebe0]">
                        <td className="py-3 pr-2 text-typography-900">
                          {openChart ? (
                            <button
                              type="button"
                              onClick={() =>
                                openChart({ chartId: "TSQ-089", filters: { course: row.id } })
                              }
                              className="min-h-11 text-left text-[#2a5db0] underline"
                              data-testid={`statistics-course-table-open-${row.id}`}
                            >
                              {row.title}
                            </button>
                          ) : (
                            row.title
                          )}
                        </td>
                        <td className="p-2 text-typography-700">{row.learnersAssigned}</td>
                        <td className="p-2 text-typography-700">
                          {notStarted > 0 && openChart ? (
                            <button
                              type="button"
                              onClick={() =>
                                openChart({
                                  chartId: "TSQ-089",
                                  filters: { course: row.id },
                                  show: "not_started",
                                })
                              }
                              className="min-h-11 text-[#2a5db0] underline"
                              aria-label={t("statisticsLibrary.courseLinks.seeWho", {
                                title: row.title,
                              })}
                            >
                              {notStarted}
                            </button>
                          ) : (
                            notStarted
                          )}
                        </td>
                        <td className="p-2 text-typography-700">{row.learnersStarted}</td>
                        <td className="p-2 text-typography-700">
                          <span className="flex items-center gap-2">
                            <span className="h-2 w-16 rounded bg-[#efebe0]" aria-hidden="true">
                              <span
                                className="block h-2 rounded bg-[#1e6b3a]"
                                style={{ width: `${donePct}%` }}
                              />
                            </span>
                            {row.learnersCompleted100} ({donePct}%)
                          </span>
                        </td>
                        <td className="p-2 text-typography-700">
                          {row.medianCompletionDays == null ? "—" : row.medianCompletionDays}
                        </td>
                        <td className="p-2 text-typography-700">{row.inProgressStalled}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              offset={offset}
              shown={table.data.length}
              total={table.count}
              onChange={setOffset}
            />
          </div>
        )}
      </StatCard>
    </div>
  );
};

// ── Shared bars ─────────────────────────────────────────────────

const Bars = ({
  rows,
}: {
  rows: Array<{
    key: string;
    label: string;
    count: number;
    colour: string;
    suffix?: string;
    /** Makes the label a link, for bars that open a list of their own. */
    onOpen?: () => void;
    openLabel?: string;
  }>;
}) => {
  const top = Math.max(1, ...rows.map(r => r.count));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map(row => (
        <li key={row.key} className="flex items-center gap-3 text-sm">
          {row.onOpen ? (
            <button
              type="button"
              onClick={row.onOpen}
              aria-label={row.openLabel}
              title={row.label}
              className="min-h-11 flex-[0_0_38%] truncate text-left text-[#2a5db0] underline"
              data-testid={`statistics-bar-open-${row.key}`}
            >
              {row.label}
            </button>
          ) : (
            <span className="flex-[0_0_38%] truncate text-typography-900">{row.label}</span>
          )}
          <span className="h-3 flex-1 rounded-md bg-[#efebe0]">
            <span
              className="block h-3 rounded-md"
              style={{ width: `${(row.count / top) * 100}%`, background: row.colour }}
            />
          </span>
          <span className="flex-[0_0_64px] text-right font-semibold text-typography-900">
            {row.count}
            {row.suffix ? ` ${row.suffix}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
};

// ── TSQ-014 Courses in use and idle ────────────────────────────

const CoursesInUse = ({ data }: DataRendererProps<CoursesInUseData>) => {
  const { t } = useTranslation();
  if (data.total === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.courses.none")}</p>;
  }
  const parts = [
    { key: "inUse", count: data.inUse, colour: "#2a5db0" },
    { key: "idle", count: data.idle, colour: "#8f8a7e" },
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="statistics-courses-in-use">
      <div
        className="flex h-7 gap-0.5 overflow-hidden rounded-md"
        role="img"
        aria-label={parts
          .map(p => `${t(`statisticsLibrary.courses.${p.key}`)} ${p.count}`)
          .join(", ")}
      >
        {parts
          .filter(p => p.count > 0)
          .map(p => (
            <div
              key={p.key}
              style={{ width: `${(p.count / data.total) * 100}%`, background: p.colour }}
            />
          ))}
      </div>
      <ul className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        {parts.map(p => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: p.colour }} />
            {t(`statisticsLibrary.courses.${p.key}`)}{" "}
            <strong className="font-semibold">{p.count}</strong>
          </li>
        ))}
      </ul>
      {data.truncated && (
        <p className="text-xs text-typography-500">
          {t("statisticsLibrary.courses.truncated", { count: data.total })}
        </p>
      )}
    </div>
  );
};

const coursesInUseTakeaway = (data: CoursesInUseData, t: TFunction) =>
  data.total > 0
    ? t("statisticsLibrary.takeaway.coursesInUse", {
        inUse: data.inUse,
        total: data.total,
        idle: data.idle,
      })
    : null;

// ── TSQ-015 / TSQ-016 Courses ranked ───────────────────────────

/** `show`: the rows of Completion by learner a bar opens on. */
const makeCourseRanking = (noneKey: string, colour: string, show: string) =>
  function CourseRanking({ data }: DataRendererProps<CourseRankingData>) {
    const { t } = useTranslation();
    const openChart = useOpenChart();
    if (data.rows.length === 0) {
      return <p className="text-sm text-typography-600">{t(noneKey)}</p>;
    }
    return (
      <div className="flex flex-col gap-2" data-testid="statistics-course-ranking">
        <Bars
          rows={data.rows.map(r => ({
            key: r.id,
            label: r.title,
            count: r.count,
            colour,
            onOpen: openChart
              ? () => openChart({ chartId: "TSQ-089", filters: { course: r.id }, show })
              : undefined,
            openLabel: t("statisticsLibrary.courseLinks.seeWho", { title: r.title }),
          }))}
        />
        {openChart && (
          <p className="text-xs text-typography-500">{t("statisticsLibrary.courseLinks.hint")}</p>
        )}
      </div>
    );
  };

const StalledCourses = makeCourseRanking("statisticsLibrary.stalled.none", "#b4490a", "stalled");
const NotStartedCourses = makeCourseRanking(
  "statisticsLibrary.notStarted.none",
  "#c98a1b",
  "not_started",
);

const stalledTakeaway = (data: CourseRankingData, t: TFunction) =>
  data.rows[0]
    ? t("statisticsLibrary.takeaway.stalled", {
        title: data.rows[0].title,
        count: data.rows[0].count,
      })
    : null;

const notStartedTakeaway = (data: CourseRankingData, t: TFunction) =>
  data.rows[0]
    ? t("statisticsLibrary.takeaway.notStarted", {
        title: shorten(data.rows[0].title),
        count: data.rows[0].count,
      })
    : null;

// ── TSQ-017 Course completion funnel ───────────────────────────

const CourseFunnel = ({ data }: DataRendererProps<CourseFunnelData>) => {
  const { t } = useTranslation();
  const assigned = data.stages[0]?.count ?? 0;
  if (assigned === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.funnel.none")}</p>;
  }
  return (
    <ol className="flex flex-col gap-3" data-testid="statistics-course-funnel">
      {data.stages.map((stage, index) => {
        const pct = Math.round((stage.count / assigned) * 100);
        return (
          <li key={stage.key} className="flex items-center gap-3 text-sm">
            <span className="flex-[0_0_88px] text-typography-900">
              {t(`statisticsLibrary.funnel.${stage.key}`)}
            </span>
            <span className="h-6 flex-1 rounded bg-[#efebe0]">
              <span
                className="block h-6 rounded"
                style={{
                  width: `${pct}%`,
                  background: stage.key === "completed" ? "#1e6b3a" : "#2a5db0",
                }}
              />
            </span>
            <span className="flex-[0_0_120px] text-right">
              <strong className="font-semibold text-typography-900">{stage.count}</strong>
              {index > 0 && (
                <span className="ml-1 text-typography-600">
                  {t("statisticsLibrary.funnel.ofAssigned", { percent: pct })}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

const courseFunnelTakeaway = (data: CourseFunnelData, t: TFunction) => {
  const assigned = data.stages[0]?.count ?? 0;
  if (assigned === 0) return null;
  const completed = data.stages[3]?.count ?? 0;
  return t("statisticsLibrary.takeaway.funnel", {
    assigned,
    completed,
    percent: Math.round((completed / assigned) * 100),
  });
};

// ── TSQ-020 Session scores ─────────────────────────────────────

const BIN_LABELS = ["0", "10", "20", "30", "40", "50", "60", "70", "80", "90"];

const ScoreDistribution = ({ data }: DataRendererProps<ScoreDistributionData>) => {
  const { t } = useTranslation();
  if (data.sessions === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.scores.none")}</p>;
  }
  const top = Math.max(1, ...data.bins);
  return (
    <div className="flex flex-col gap-1" data-testid="statistics-score-distribution">
      <div
        className="flex h-36 items-end gap-1.5 border-b border-[#cfc9bb]"
        role="img"
        aria-label={data.bins.map((n, i) => `${BIN_LABELS[i]}: ${n}`).join(", ")}
      >
        {data.bins.map((n, i) => (
          <div
            key={BIN_LABELS[i]}
            title={`${BIN_LABELS[i]} to ${i === 9 ? 100 : Number(BIN_LABELS[i]) + 9}: ${n}`}
            className="flex-1 rounded-t"
            style={{
              height: `${(n / top) * 100}%`,
              background: i < 4 ? "#b4490a" : "#2a5db0",
              minHeight: n > 0 ? 2 : 0,
            }}
          />
        ))}
      </div>
      <div className="flex gap-1.5 text-[11px] text-typography-600">
        {BIN_LABELS.map(label => (
          <span key={label} className="flex-1 text-center">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
};

const scoreDistributionTakeaway = (data: ScoreDistributionData, t: TFunction) =>
  data.sessions > 0 && data.median !== null
    ? t("statisticsLibrary.takeaway.scores", { median: data.median, count: data.sessions })
    : null;

// ── TSQ-021 Improving, holding or declining ────────────────────

const TREND_PARTS = [
  { key: "improving", colour: "#1e6b3a" },
  { key: "holding", colour: "#8f8a7e" },
  { key: "declining", colour: "#b4490a" },
] as const;

const LearnerTrends = ({ data }: DataRendererProps<LearnerTrendData>) => {
  const { t } = useTranslation();
  if (data.total === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.trends.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="statistics-learner-trends">
      <div
        className="flex h-7 gap-0.5 overflow-hidden rounded-md"
        role="img"
        aria-label={TREND_PARTS.map(
          p => `${t(`statisticsLibrary.trends.${p.key}`)} ${data[p.key]}`,
        ).join(", ")}
      >
        {TREND_PARTS.filter(p => data[p.key] > 0).map(p => (
          <div
            key={p.key}
            style={{ width: `${(data[p.key] / data.total) * 100}%`, background: p.colour }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        {TREND_PARTS.map(p => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: p.colour }} />
            {t(`statisticsLibrary.trends.${p.key}`)}{" "}
            <strong className="font-semibold">{data[p.key]}</strong>
          </li>
        ))}
      </ul>
      <p className="text-xs text-typography-500">
        {t("statisticsLibrary.trends.rule", { points: data.threshold })}
      </p>
    </div>
  );
};

const learnerTrendsTakeaway = (data: LearnerTrendData, t: TFunction) =>
  data.total > 0
    ? t("statisticsLibrary.takeaway.trends", { improving: data.improving, total: data.total })
    : null;

// ── TSQ-022 Hardest and easiest scenarios ──────────────────────

const ScenarioScores = ({ data }: DataRendererProps<ScenarioScoresData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.scenarios.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-2" data-testid="statistics-scenario-scores">
      <p className="text-xs text-typography-500">{t("statisticsLibrary.scenarios.order")}</p>
      <ul className="flex flex-col gap-3">
        {data.rows.map(row => (
          <li key={row.scenarioId} className="flex items-center gap-3 text-sm">
            <span className="flex-[0_0_44%] truncate text-typography-900" title={row.title}>
              {row.title}
            </span>
            <span className="h-3 flex-1 rounded-md bg-[#efebe0]">
              <span
                className="block h-3 rounded-md"
                style={{
                  width: `${row.averageScore}%`,
                  background: row.averageScore < 60 ? "#b4490a" : "#2a5db0",
                }}
              />
            </span>
            <span className="flex-[0_0_120px] whitespace-nowrap text-right text-typography-700">
              <strong className="font-semibold text-typography-900">{row.averageScore}</strong>{" "}
              {t("statisticsLibrary.scenarios.sessions", { count: row.sessions })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const scenarioScoresTakeaway = (data: ScenarioScoresData, t: TFunction) => {
  if (data.rows.length === 0) return null;
  const hardest = data.rows[0];
  const easiest = data.rows[data.rows.length - 1];
  if (hardest.scenarioId === easiest.scenarioId) {
    return t("statisticsLibrary.takeaway.scenarioOne", {
      title: shorten(hardest.title),
      score: hardest.averageScore,
    });
  }
  return t("statisticsLibrary.takeaway.scenarios", {
    hardest: shorten(hardest.title),
    hardScore: hardest.averageScore,
    easiest: shorten(easiest.title),
    easyScore: easiest.averageScore,
  });
};

// ── TSQ-026 Ratings ────────────────────────────────────────────

const Ratings = ({ data }: DataRendererProps<RatingsData>) => {
  const { t } = useTranslation();
  if (data.count === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.ratings.none")}</p>;
  }
  const top = Math.max(1, ...data.stars);
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-ratings">
      <p className="font-secondary text-4xl font-semibold text-typography-900">
        {data.average?.toFixed(1)}
        <span className="ml-1 text-sm font-normal text-typography-600">
          {t("statisticsLibrary.ratings.outOfFive")}
        </span>
      </p>
      <ul className="flex flex-col gap-2">
        {[5, 4, 3, 2, 1].map(star => (
          <li key={star} className="flex items-center gap-3 text-sm">
            <span className="w-14 text-typography-700">
              {t("statisticsLibrary.ratings.stars", { count: star })}
            </span>
            <span className="h-3 flex-1 rounded-md bg-[#efebe0]">
              <span
                className="block h-3 rounded-md bg-[#2a5db0]"
                style={{ width: `${(data.stars[star - 1] / top) * 100}%` }}
              />
            </span>
            <span className="w-10 text-right font-semibold text-typography-900">
              {data.stars[star - 1]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const ratingsTakeaway = (data: RatingsData, t: TFunction) =>
  data.count > 0 && data.average !== null
    ? t("statisticsLibrary.takeaway.ratings", {
        average: data.average.toFixed(1),
        count: data.count,
      })
    : null;

// ── TSQ-027 Sessions reviewed ──────────────────────────────────

const ReviewCoverage = ({ data }: DataRendererProps<ReviewCoverageData>) => {
  const { t } = useTranslation();
  if (data.completedSessions === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.reviews.none")}</p>;
  }
  const pct = Math.round((data.reviewedSessions / data.completedSessions) * 100);
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-review-coverage">
      <p className="font-secondary text-4xl font-semibold text-typography-900">
        {data.reviewedSessions}
        <span className="ml-1 text-sm font-normal text-typography-600">
          {t("statisticsLibrary.reviews.ofCompleted", { total: data.completedSessions })}
        </span>
      </p>
      <span
        className="h-3 rounded-md bg-[#efebe0]"
        role="img"
        aria-label={t("statisticsLibrary.reviews.percent", { percent: pct })}
      >
        <span className="block h-3 rounded-md bg-[#1e6b3a]" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
};

const reviewCoverageTakeaway = (data: ReviewCoverageData, t: TFunction) =>
  data.completedSessions > 0
    ? t("statisticsLibrary.takeaway.reviews", {
        reviewed: data.reviewedSessions,
        total: data.completedSessions,
      })
    : null;

// ── TSQ-005 Practice by weekday and hour ───────────────────────

const HOUR_BANDS = [0, 3, 6, 9, 12, 15, 18, 21];
const HEAT_RAMP = ["#eaf0fa", "#bcd0ee", "#7fa3d9", "#3f73c2", "#1d4a94"];

/** Short weekday names in the page language: 1 January 2024 was a Monday. */
const weekdayNames = (language: string): string[] =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(language, { weekday: "short" }),
  );

const PracticeHeatmap = ({ data }: DataRendererProps<PracticeHeatmapData>) => {
  const { t, i18n } = useTranslation();
  if (data.sessions === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.heatmap.none")}</p>;
  }
  const days = weekdayNames(i18n.language);
  const top = Math.max(1, ...data.cells.flat());
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / top) * 4)));
  return (
    <div className="flex flex-col gap-2" data-testid="statistics-practice-heatmap">
      <div className="grid grid-cols-[56px_repeat(8,minmax(0,1fr))] gap-1 text-[11px] text-typography-600">
        <span />
        {HOUR_BANDS.map(h => (
          <span key={h} className="text-center">
            {h}
          </span>
        ))}
        {data.cells.map((row, d) => (
          <div key={days[d]} className="contents">
            <span className="self-center text-xs text-typography-700">{days[d]}</span>
            {row.map((n, b) => (
              <span
                key={HOUR_BANDS[b]}
                title={t("statisticsLibrary.heatmap.cell", {
                  day: days[d],
                  from: HOUR_BANDS[b],
                  to: HOUR_BANDS[b] + 3,
                  count: n,
                })}
                className="h-7 rounded"
                style={{ background: HEAT_RAMP[level(n)] }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs text-typography-600">
        {t("statisticsLibrary.heatmap.fewer")}
        {HEAT_RAMP.map(colour => (
          <span key={colour} className="h-3.5 w-3.5 rounded-sm" style={{ background: colour }} />
        ))}
        {t("statisticsLibrary.heatmap.more")}
      </div>
      <p className="text-xs text-typography-500">
        {t("statisticsLibrary.heatmap.timezone", { timezone: data.timezone })}
      </p>
    </div>
  );
};

const practiceHeatmapTakeaway = (data: PracticeHeatmapData, t: TFunction) => {
  if (data.sessions === 0) return null;
  let best = { d: 0, b: 0, n: -1 };
  data.cells.forEach((row, d) =>
    row.forEach((n, b) => {
      if (n > best.n) best = { d, b, n };
    }),
  );
  const language =
    typeof document !== "undefined" ? document.documentElement.lang || undefined : undefined;
  const day = new Date(2024, 0, 1 + best.d).toLocaleDateString(language, { weekday: "long" });
  return t("statisticsLibrary.takeaway.heatmap", {
    day,
    from: HOUR_BANDS[best.b],
    to: HOUR_BANDS[best.b] + 3,
  });
};

// ── TSQ-006 Session length ─────────────────────────────────────

const SessionLength = ({ data }: DataRendererProps<SessionLengthData>) => {
  const { t } = useTranslation();
  if (data.sessions === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.length.none")}</p>;
  }
  const bounds = data.boundsMinutes;
  const label = (i: number) => {
    if (i === 0) return t("statisticsLibrary.length.under", { max: bounds[0] });
    if (i === bounds.length) return t("statisticsLibrary.length.over", { min: bounds[i - 1] });
    return t("statisticsLibrary.length.between", { min: bounds[i - 1], max: bounds[i] });
  };
  return (
    <div data-testid="statistics-session-length">
      <Bars
        rows={data.bins.map((count, i) => ({
          key: String(i),
          label: label(i),
          count,
          colour: "#2a5db0",
        }))}
      />
    </div>
  );
};

const sessionLengthTakeaway = (data: SessionLengthData, t: TFunction) =>
  data.sessions > 0 && data.medianMinutes !== null
    ? t("statisticsLibrary.takeaway.length", {
        median: data.medianMinutes,
        count: data.sessions,
      })
    : null;

// ── TSQ-011 Activation funnel ──────────────────────────────────

const Activation = ({ data }: DataRendererProps<ActivationData>) => {
  const { t } = useTranslation();
  const registered = data.stages[0]?.count ?? 0;
  if (registered === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.activation.none")}</p>;
  }
  return (
    <ol className="flex flex-col gap-3" data-testid="statistics-activation">
      {data.stages.map((stage, index) => {
        const pct = Math.round((stage.count / registered) * 100);
        return (
          <li key={stage.key} className="flex items-center gap-3 text-sm">
            <span className="flex-[0_0_42%] text-typography-900">
              {t(`statisticsLibrary.activation.${stage.key}`)}
            </span>
            <span className="h-6 flex-1 rounded bg-[#efebe0]">
              <span
                className="block h-6 rounded"
                style={{
                  width: `${pct}%`,
                  background: index === data.stages.length - 1 ? "#1e6b3a" : "#2a5db0",
                }}
              />
            </span>
            <span className="flex-[0_0_56px] text-right font-semibold text-typography-900">
              {stage.count}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

const activationTakeaway = (data: ActivationData, t: TFunction) => {
  const registered = data.stages[0]?.count ?? 0;
  if (registered === 0) return null;
  return t("statisticsLibrary.takeaway.activation", {
    started: data.stages[1]?.count ?? 0,
    registered,
    recent: data.stages[3]?.count ?? 0,
  });
};

// ── TSQ-012 Regular and bursty practice ────────────────────────

const REGULARITY_PARTS = [
  { key: "regular", colour: "#2a5db0" },
  { key: "occasional", colour: "#c98a1b" },
  { key: "bursty", colour: "#8f8a7e" },
] as const;

const Regularity = ({ data }: DataRendererProps<RegularityData>) => {
  const { t } = useTranslation();
  if (data.total === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.regularity.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="statistics-regularity">
      <div
        className="flex h-7 gap-0.5 overflow-hidden rounded-md"
        role="img"
        aria-label={REGULARITY_PARTS.map(
          p => `${t(`statisticsLibrary.regularity.${p.key}`)} ${data[p.key]}`,
        ).join(", ")}
      >
        {REGULARITY_PARTS.filter(p => data[p.key] > 0).map(p => (
          <div
            key={p.key}
            style={{ width: `${(data[p.key] / data.total) * 100}%`, background: p.colour }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        {REGULARITY_PARTS.map(p => (
          <li key={p.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: p.colour }} />
            {t(`statisticsLibrary.regularity.${p.key}`)}{" "}
            <strong className="font-semibold">{data[p.key]}</strong>
          </li>
        ))}
      </ul>
      <p className="text-xs text-typography-500">
        {t("statisticsLibrary.regularity.rule", { weeks: data.weeks })}
      </p>
    </div>
  );
};

const regularityTakeaway = (data: RegularityData, t: TFunction) =>
  data.total > 0
    ? t("statisticsLibrary.takeaway.regularity", {
        regular: data.regular,
        total: data.total,
        bursty: data.bursty,
      })
    : null;

// ── TSQ-018 Drop-off by item format ────────────────────────────

/** A readable fallback for a kind of item this build has no translation for. */
const humaniseType = (type: string) =>
  type.charAt(0) + type.slice(1).toLowerCase().replace(/_/g, " ");

const useItemTypeLabel = () => {
  const { t, i18n } = useTranslation();
  return (type: string) =>
    i18n.exists(`statisticsLibrary.itemTypes.${type}`)
      ? t(`statisticsLibrary.itemTypes.${type}`)
      : humaniseType(type);
};

const ItemFormats = ({ data }: DataRendererProps<ItemFormatData>) => {
  const { t } = useTranslation();
  const typeLabel = useItemTypeLabel();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.formats.none")}</p>;
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="statistics-item-formats">
      {data.rows.map(row => (
        <li key={row.type} className="flex flex-col gap-1 text-sm">
          <span className="flex items-center justify-between gap-3">
            <span className="text-typography-900">{typeLabel(row.type)}</span>
            <span className="text-typography-600">
              {t("statisticsLibrary.formats.finished", {
                percent: row.completedPercent,
                completed: row.completed,
                reached: row.reached,
              })}
            </span>
          </span>
          <span className="h-3 rounded-md bg-[#efebe0]">
            <span
              className="block h-3 rounded-md"
              style={{
                width: `${row.completedPercent}%`,
                background: row.completedPercent < 80 ? "#b4490a" : "#1e6b3a",
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
};

const makeItemFormatsTakeaway = () =>
  function itemFormatsTakeaway(data: ItemFormatData, t: TFunction) {
    const worst = data.rows[0];
    if (!worst) return null;
    return t("statisticsLibrary.takeaway.formats", {
      type: t(`statisticsLibrary.itemTypes.${worst.type}`, {
        defaultValue: humaniseType(worst.type),
      }),
      percent: worst.completedPercent,
    });
  };

// ── TSQ-019 Quiz pass rate ─────────────────────────────────────

const QuizPass = ({ data }: DataRendererProps<QuizPassData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.quiz.none")}</p>;
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="statistics-quiz-pass">
      {data.rows.map(row => (
        <li key={row.title} className="flex flex-col gap-1 text-sm">
          <span className="flex items-center justify-between gap-3">
            <span className="truncate text-typography-900" title={row.title}>
              {row.title}
            </span>
            <span className="flex-none text-typography-600">
              {t("statisticsLibrary.quiz.passed", {
                percent: row.passRatePercent,
                count: row.attempts,
              })}
            </span>
          </span>
          <span className="h-3 rounded-md bg-[#efebe0]">
            <span
              className="block h-3 rounded-md"
              style={{
                width: `${row.passRatePercent}%`,
                background: row.passRatePercent < 50 ? "#b4490a" : "#2a5db0",
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
};

const quizPassTakeaway = (data: QuizPassData, t: TFunction) =>
  data.rows[0]
    ? t("statisticsLibrary.takeaway.quiz", {
        title: shorten(data.rows[0].title),
        percent: data.rows[0].passRatePercent,
        count: data.rows[0].attempts,
      })
    : null;

// ── TSQ-024 Skills before and after ────────────────────────────

/** Skill levels run from 1 to 5. */
const levelPercent = (level: number) => ((level - 1) / 4) * 100;

const SkillChange = ({ data }: DataRendererProps<SkillChangeData>) => {
  const { t, i18n } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.skills.none")}</p>;
  }
  const label = (skill: string) =>
    i18n.exists(`statisticsLibrary.skills.names.${skill}`)
      ? t(`statisticsLibrary.skills.names.${skill}`)
      : humaniseType(skill);
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-skill-change">
      <div className="flex flex-wrap gap-4 text-xs text-typography-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full border-2 border-[#2a5db0] bg-white" />
          {t("statisticsLibrary.skills.first")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-primary-500" />
          {t("statisticsLibrary.skills.latest")}
        </span>
        <span>{t("statisticsLibrary.skills.scale")}</span>
      </div>
      <ul className="flex flex-col gap-3">
        {data.rows.map(row => {
          const from = Math.min(levelPercent(row.first), levelPercent(row.latest));
          const width = Math.abs(levelPercent(row.latest) - levelPercent(row.first));
          const delta = Math.round((row.latest - row.first) * 10) / 10;
          return (
            <li key={row.skill} className="flex items-center gap-3 text-sm">
              <span className="flex-[0_0_120px] truncate text-typography-900">
                {label(row.skill)}
              </span>
              <span className="relative h-4 flex-1">
                <span className="absolute left-0 right-0 top-[7px] h-0.5 bg-background-tertiary" />
                <span
                  className="absolute top-[7px] h-0.5 bg-primary-500"
                  style={{ left: `${from}%`, width: `${width}%` }}
                />
                <span
                  className="absolute top-0.5 -ml-1.5 h-3 w-3 rounded-full border-2 border-primary-500 bg-white"
                  style={{ left: `${levelPercent(row.first)}%` }}
                />
                <span
                  className="absolute top-0.5 -ml-1.5 h-3 w-3 rounded-full bg-primary-500"
                  style={{ left: `${levelPercent(row.latest)}%` }}
                />
              </span>
              <span className="flex-[0_0_48px] text-right font-semibold text-typography-900">
                {delta > 0 ? `+${delta}` : delta}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const skillChangeTakeaway = (data: SkillChangeData, t: TFunction) => {
  if (data.rows.length === 0) return null;
  const weakest = data.rows[0];
  const gainer = data.rows.reduce((best, r) =>
    r.latest - r.first > best.latest - best.first ? r : best,
  );
  const delta = Math.round((gainer.latest - gainer.first) * 10) / 10;
  if (delta < 0.1) return t("statisticsLibrary.takeaway.skillsFlat");
  return t("statisticsLibrary.takeaway.skills", {
    weakest: t(`statisticsLibrary.skills.names.${weakest.skill}`, {
      defaultValue: humaniseType(weakest.skill),
    }),
    level: weakest.latest,
    gain: t(`statisticsLibrary.skills.names.${gainer.skill}`, {
      defaultValue: humaniseType(gainer.skill),
    }),
    delta,
  });
};

// ── TSQ-038 and TSQ-039: a card of named numbers ───────────────

const formatMeasure = (
  measure: MeasuresData["measures"][number],
  t: TFunction,
  language: string,
): string => {
  if (measure.format === "date") {
    return measure.text ? new Date(measure.text).toLocaleDateString(language) : "—";
  }
  if (measure.value === null) return "—";
  switch (measure.format) {
    case "days":
      return t("statisticsLibrary.measures.formatDays", { value: measure.value });
    case "minutes":
      return t("statisticsLibrary.measures.formatMinutes", { value: measure.value });
    case "score":
      return t("statisticsLibrary.measures.formatScore", { value: measure.value });
    case "percent":
      return `${measure.value}%`;
    default:
      return String(measure.value);
  }
};

const Measures = ({ data }: DataRendererProps<MeasuresData>) => {
  const { t, i18n } = useTranslation();
  return (
    <dl
      className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3"
      data-testid="statistics-measures"
    >
      {data.measures.map(measure => (
        <div key={measure.key} className="flex flex-col gap-1">
          <dt className="text-xs text-typography-600">
            {t(`statisticsLibrary.measures.${measure.key}`)}
          </dt>
          <dd className="text-2xl font-semibold text-typography-900">
            {formatMeasure(measure, t, i18n.language)}
          </dd>
        </div>
      ))}
    </dl>
  );
};

const measureValue = (data: MeasuresData, key: string) =>
  data.measures.find(m => m.key === key)?.value ?? 0;

// ── TSQ-038 and TSQ-039: counts of courses and of learners on them ──

const coursesByStatusTakeaway = (data: MeasuresData, t: TFunction) => {
  const courses = measureValue(data, "courses");
  return courses === 0
    ? t("statisticsLibrary.takeaway.coursesNone")
    : t("statisticsLibrary.takeaway.courses", { live: measureValue(data, "live"), courses });
};

const participationTakeaway = (data: MeasuresData, t: TFunction) => {
  const learners = measureValue(data, "learnersWithCourses");
  return learners === 0
    ? t("statisticsLibrary.takeaway.participationNone")
    : t("statisticsLibrary.takeaway.participationEach", {
        learners,
        notStarted: measureValue(data, "notStartedAny"),
      });
};

// ── TSQ-042 Course performance since launch ─────────────────────

const CoursePerformance = ({ data }: DataRendererProps<CoursePerformanceData>) => {
  const { t } = useTranslation();
  const started = t("statisticsLibrary.performance.started");
  const finished = t("statisticsLibrary.performance.finished");
  const rows = useMemo(
    () =>
      data.weeks.flatMap(w => [
        { group: started, key: w.week, value: w.started },
        { group: finished, key: w.week, value: w.completed },
      ]),
    [data, started, finished],
  );
  if (data.weeks.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.performance.none")}</p>;
  }
  return (
    <div data-testid="statistics-course-performance">
      <LineChart
        data={rows}
        options={lineOpts({
          leftTitle: t("statisticsLibrary.performance.axis"),
          bottomTitle: t("statisticsLibrary.performance.week"),
          colorScale: { [started]: PALETTE.blue, [finished]: PALETTE.green },
          extra: { curve: "curveLinear" },
        })}
      />
    </div>
  );
};

const coursePerformanceTakeaway = (data: CoursePerformanceData, t: TFunction) =>
  data.enrolled > 0
    ? t("statisticsLibrary.takeaway.performance", {
        completed: data.completed,
        enrolled: data.enrolled,
      })
    : null;

const practiceRhythmTakeaway = (data: MeasuresData, t: TFunction) =>
  measureValue(data, "sessions") === 0
    ? t("statisticsLibrary.takeaway.rhythmNone")
    : t("statisticsLibrary.takeaway.rhythm", {
        sessions: measureValue(data, "sessions"),
        weeks: measureValue(data, "activeWeeks"),
      });

// ── TSQ-043 Time to finish a course ────────────────────────────

const TimeToFinish = ({ data }: DataRendererProps<TimeToFinishData>) => {
  const { t } = useTranslation();
  if (data.completed === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.finish.none")}</p>;
  }
  const bounds = data.boundsDays;
  const label = (i: number) => {
    if (i === 0) return t("statisticsLibrary.finish.under", { max: bounds[0] });
    if (i === bounds.length) return t("statisticsLibrary.finish.over", { min: bounds[i - 1] });
    return t("statisticsLibrary.finish.between", { min: bounds[i - 1], max: bounds[i] });
  };
  return (
    <div data-testid="statistics-time-to-finish">
      <Bars
        rows={data.bins.map((count, i) => ({
          key: String(i),
          label: label(i),
          count,
          colour: "rgb(var(--color-primary-500))",
        }))}
      />
    </div>
  );
};

const timeToFinishTakeaway = (data: TimeToFinishData, t: TFunction) =>
  data.completed > 0 && data.medianDays !== null
    ? t("statisticsLibrary.takeaway.finish", { median: data.medianDays, count: data.completed })
    : null;

// ── TSQ-045 Module funnel ──────────────────────────────────────

const ModuleFunnel = ({ data }: DataRendererProps<ModuleFunnelData>) => {
  const { t } = useTranslation();
  const top = Math.max(1, ...data.rows.map(r => r.reached));
  if (data.rows.length === 0 || (top === 1 && data.rows.every(r => r.reached === 0))) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.modules.none")}</p>;
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="statistics-module-funnel">
      {data.rows.map(row => (
        <li key={row.sectionId} className="flex items-center gap-3 text-sm">
          <span className="flex-[0_0_32%] truncate text-typography-900" title={row.title}>
            {row.title}
          </span>
          <span className="relative h-3 flex-1 rounded-md bg-background-tertiary">
            <span
              className="absolute left-0 top-0 h-3 rounded-md bg-primary-200"
              style={{ width: `${(row.reached / top) * 100}%` }}
            />
            <span
              className="absolute left-0 top-0 h-3 rounded-md bg-primary-500"
              style={{ width: `${(row.completed / top) * 100}%` }}
            />
          </span>
          <span className="flex-[0_0_96px] text-right text-typography-700">
            {t("statisticsLibrary.modules.finished", {
              completed: row.completed,
              reached: row.reached,
            })}
          </span>
        </li>
      ))}
    </ul>
  );
};

const moduleFunnelTakeaway = (data: ModuleFunnelData, t: TFunction) => {
  const stalls = data.rows
    .filter(r => r.reached > 0 && r.completed < r.reached)
    .sort((a, b) => a.completed / a.reached - b.completed / b.reached);
  if (data.rows.every(r => r.reached === 0)) return null;
  if (stalls.length === 0) return t("statisticsLibrary.takeaway.moduleClear");
  const worst = stalls[0];
  return t("statisticsLibrary.takeaway.moduleDropoff", {
    title: worst.title,
    completed: worst.completed,
    reached: worst.reached,
  });
};

// ── TSQ-046 Time per module ────────────────────────────────────

const moduleTimeUnit = (data: ModuleTimeData) => {
  const longest = Math.max(0, ...data.rows.map(r => r.medianMinutes));
  return longest >= 180 ? "hours" : "minutes";
};

const writeModuleTime = (minutes: number, unit: "hours" | "minutes", t: TFunction) =>
  unit === "hours"
    ? t("statisticsLibrary.modules.hours", { value: Math.round((minutes / 60) * 10) / 10 })
    : t("statisticsLibrary.modules.minutes", { value: minutes });

const ModuleTime = ({ data }: DataRendererProps<ModuleTimeData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.modules.timeNone")}</p>;
  }
  const unit = moduleTimeUnit(data);
  return (
    <div data-testid="statistics-module-time" className="flex flex-col gap-3">
      <Bars
        rows={data.rows.map(row => ({
          key: row.sectionId,
          label: row.title,
          count:
            unit === "hours" ? Math.round((row.medianMinutes / 60) * 10) / 10 : row.medianMinutes,
          colour: "rgb(var(--color-primary-500))",
          suffix:
            unit === "hours"
              ? t("statisticsLibrary.modules.hoursShort")
              : t("statisticsLibrary.modules.minutesShort"),
        }))}
      />
      <p className="text-xs text-typography-500">{t("statisticsLibrary.modules.timeRule")}</p>
    </div>
  );
};

const moduleTimeTakeaway = (data: ModuleTimeData, t: TFunction) => {
  if (data.rows.length === 0) return null;
  const longest = data.rows.reduce((a, b) => (b.medianMinutes > a.medianMinutes ? b : a));
  return t("statisticsLibrary.takeaway.moduleTime", {
    title: longest.title,
    time: writeModuleTime(longest.medianMinutes, moduleTimeUnit(data), t),
  });
};

// ── TSQ-053 Roleplay length and attempts ───────────────────────

const RoleplayAttempts = ({ data }: DataRendererProps<RoleplayAttemptsData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.roleplay.none")}</p>;
  }
  return (
    <table className="w-full text-sm" data-testid="statistics-roleplay-attempts">
      <thead>
        <tr className="text-left text-xs text-typography-600">
          <th className="pb-2 font-normal">{t("statisticsLibrary.roleplay.title")}</th>
          <th className="pb-2 text-right font-normal">
            {t("statisticsLibrary.roleplay.finished")}
          </th>
          <th className="pb-2 text-right font-normal">{t("statisticsLibrary.roleplay.tries")}</th>
          <th className="pb-2 text-right font-normal">{t("statisticsLibrary.roleplay.length")}</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map(row => (
          <tr key={row.itemId} className="border-t border-border-light">
            <td
              className="max-w-0 truncate py-2 pr-3 text-typography-900"
              title={row.courseTitle ? `${row.title} · ${row.courseTitle}` : row.title}
            >
              {row.title}
              {row.courseTitle && (
                <span className="ml-1 text-xs text-typography-500">· {row.courseTitle}</span>
              )}
            </td>
            <td className="py-2 text-right">{row.learners}</td>
            <td className="py-2 text-right">{row.averageAttempts ?? "—"}</td>
            <td className="py-2 text-right">
              {row.averageMinutes === null
                ? "—"
                : t("statisticsLibrary.measures.formatMinutes", { value: row.averageMinutes })}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

const roleplayAttemptsTakeaway = (data: RoleplayAttemptsData, t: TFunction) => {
  const tried = data.rows.filter(r => r.averageAttempts !== null && r.learners > 0);
  if (tried.length === 0) return null;
  const most = tried.reduce((a, b) =>
    (b.averageAttempts ?? 0) > (a.averageAttempts ?? 0) ? b : a,
  );
  return t("statisticsLibrary.takeaway.roleplayTries", {
    title: most.title,
    attempts: most.averageAttempts,
  });
};

// ── TSQ-065 Skill trend ────────────────────────────────────────

const SkillTrend = ({ data }: DataRendererProps<SkillTrendData>) => {
  const { t, i18n } = useTranslation();
  const label = (skill: string) =>
    i18n.exists(`statisticsLibrary.skills.names.${skill}`)
      ? t(`statisticsLibrary.skills.names.${skill}`)
      : humaniseType(skill);
  const rows = useMemo(
    () =>
      data.skills.flatMap(s =>
        s.points.map(point => ({
          group: label(s.skill),
          key: String(point.slice),
          value: point.level,
        })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, i18n.language],
  );
  if (data.skills.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.skillTrend.none")}</p>;
  }
  return (
    <div data-testid="statistics-skill-trend">
      <LineChart
        data={rows}
        options={lineOpts({
          leftTitle: t("statisticsLibrary.skillTrend.level"),
          bottomTitle: t("statisticsLibrary.skillTrend.slice"),
          extra: { curve: "curveLinear" },
        })}
      />
    </div>
  );
};

const skillTrendTakeaway = (data: SkillTrendData, t: TFunction) => {
  const moved = data.skills
    .map(s => ({
      skill: s.skill,
      first: s.points[0].level,
      latest: s.points[s.points.length - 1].level,
    }))
    .sort((a, b) => b.latest - b.first - (a.latest - a.first));
  if (moved.length === 0) return null;
  const top = moved[0];
  return top.latest > top.first
    ? t("statisticsLibrary.takeaway.skillTrend", {
        skill: t(`statisticsLibrary.skills.names.${top.skill}`, {
          defaultValue: humaniseType(top.skill),
        }),
        first: top.first,
        latest: top.latest,
      })
    : t("statisticsLibrary.takeaway.skillTrendFlat");
};

// ── TSQ-049 Score with a new character ─────────────────────────

/** Two bars on the 1 to 4 helping-skills scale: with a familiar character, then a new one. */
const NewCharacter = ({ data }: DataRendererProps<NewCharacterData>) => {
  const { t } = useTranslation();
  if (data.familiar === null || data.unfamiliar === null) {
    return (
      <p className="text-sm text-typography-600">{t("statisticsLibrary.newCharacter.none")}</p>
    );
  }
  const bars = [
    { key: "familiar", value: data.familiar, colour: "rgb(var(--color-border-dark))" },
    { key: "unfamiliar", value: data.unfamiliar, colour: "rgb(var(--color-primary-500))" },
  ];
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-new-character">
      {bars.map(bar => (
        <div key={bar.key} className="flex flex-col gap-1 text-sm">
          <span className="flex items-center justify-between gap-3">
            <span className="text-typography-900">
              {t(`statisticsLibrary.newCharacter.${bar.key}`)}
            </span>
            <span className="text-typography-600">
              {t("statisticsLibrary.newCharacter.value", { value: bar.value })}
            </span>
          </span>
          <span className="h-3 rounded-md bg-background-tertiary">
            <span
              className="block h-3 rounded-md"
              style={{ width: `${levelPercent(bar.value)}%`, background: bar.colour }}
            />
          </span>
        </div>
      ))}
      <span className="text-xs text-typography-500">
        {t("statisticsLibrary.newCharacter.learners", { count: data.learners })}
      </span>
    </div>
  );
};

/** A change under this (of 4) reads as no change. */
const NEW_CHARACTER_SAME = 0.1;

const newCharacterTakeaway = (data: NewCharacterData, t: TFunction) => {
  if (data.familiar === null || data.unfamiliar === null || data.change === null) return null;
  const values = { familiar: data.familiar, unfamiliar: data.unfamiliar };
  return data.change <= -NEW_CHARACTER_SAME
    ? t("statisticsLibrary.takeaway.newCharacterDip", values)
    : t("statisticsLibrary.takeaway.newCharacter", values);
};

// ── TSQ-050 Helpful behaviours before and after ────────────────

const HelpfulBehaviours = ({ data }: DataRendererProps<HelpfulBehavioursData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.behaviours.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-helpful-behaviours">
      <div className="flex flex-wrap gap-4 text-xs text-typography-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-border-medium" />
          {t("statisticsLibrary.behaviours.first")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-primary-500" />
          {t("statisticsLibrary.behaviours.latest")}
        </span>
      </div>
      <ul className="flex flex-col gap-4">
        {data.rows.map(row => (
          <li key={row.code} className="flex flex-col gap-1 text-sm">
            <span className="text-typography-900">{row.text}</span>
            {[
              { key: "first", value: row.beforePercent, colour: "rgb(var(--color-border-medium))" },
              { key: "latest", value: row.afterPercent, colour: "rgb(var(--color-primary-500))" },
            ].map(bar => (
              <span key={bar.key} className="flex items-center gap-2">
                <span className="h-2.5 flex-1 rounded-md bg-background-tertiary">
                  <span
                    className="block h-2.5 rounded-md"
                    style={{ width: `${bar.value}%`, background: bar.colour }}
                  />
                </span>
                <span className="w-10 flex-none text-right text-xs text-typography-600">
                  {bar.value}%
                </span>
              </span>
            ))}
          </li>
        ))}
      </ul>
      <span className="text-xs text-typography-500">
        {t("statisticsLibrary.behaviours.learners", { count: data.learners })}
      </span>
    </div>
  );
};

const helpfulBehavioursTakeaway = (data: HelpfulBehavioursData, t: TFunction) => {
  const top = data.rows[0];
  if (!top) return null;
  return top.afterPercent > top.beforePercent
    ? t("statisticsLibrary.takeaway.behaviours", {
        text: shorten(top.text, 60),
        from: top.beforePercent,
        to: top.afterPercent,
      })
    : t("statisticsLibrary.takeaway.behavioursFlat");
};

// ── TSQ-051 Unhelpful responses over time ──────────────────────

const UnhelpfulTrend = ({ data }: DataRendererProps<UnhelpfulTrendData>) => {
  const { t } = useTranslation();
  const rows = useMemo(
    () =>
      data.points.map(point => ({
        group: t("statisticsLibrary.unhelpful.share"),
        key: String(point.slice),
        value: point.sharePercent,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  if (data.points.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.unhelpful.none")}</p>;
  }
  return (
    <div data-testid="statistics-unhelpful-trend">
      <LineChart
        data={rows}
        options={lineOpts({
          leftTitle: t("statisticsLibrary.unhelpful.share"),
          bottomTitle: t("statisticsLibrary.unhelpful.slice"),
          extra: { curve: "curveLinear" },
        })}
      />
    </div>
  );
};

/** A move under this many points of share reads as flat. */
const UNHELPFUL_FLAT_POINTS = 3;

const unhelpfulTakeaway = (data: UnhelpfulTrendData, t: TFunction) => {
  if (data.points.length < 2) return null;
  const first = data.points[0].sharePercent;
  const latest = data.points[data.points.length - 1].sharePercent;
  const values = { first, latest };
  if (first - latest >= UNHELPFUL_FLAT_POINTS)
    return t("statisticsLibrary.takeaway.unhelpfulDown", values);
  if (latest - first >= UNHELPFUL_FLAT_POINTS)
    return t("statisticsLibrary.takeaway.unhelpfulUp", values);
  return t("statisticsLibrary.takeaway.unhelpfulFlat", values);
};

// ── TSQ-055 Score by attempt number ────────────────────────────

const ScoreByAttempt = ({ data }: DataRendererProps<ScoreByAttemptData>) => {
  const { t } = useTranslation();
  if (data.steps.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.attempts.none")}</p>;
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="statistics-score-by-attempt">
      {data.steps.map(step => (
        <li key={step.attempt} className="flex flex-col gap-1 text-sm">
          <span className="flex items-center justify-between gap-3">
            <span className="text-typography-900">
              {t(`statisticsLibrary.attempts.step${step.attempt}`)}
            </span>
            <span className="flex-none text-typography-600">
              {t("statisticsLibrary.attempts.score", { score: step.averageScore })}
              {" · "}
              {t("statisticsLibrary.attempts.learners", { count: step.learners })}
            </span>
          </span>
          <span className="h-3 rounded-md bg-background-tertiary">
            <span
              className="block h-3 rounded-md bg-primary-500"
              style={{ width: `${Math.min(100, step.averageScore)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
};

/** A rise under this many points reads as no rise. */
const ATTEMPT_RISE_POINTS = 2;

const scoreByAttemptTakeaway = (data: ScoreByAttemptData, t: TFunction) => {
  if (data.steps.length < 2) return null;
  const first = data.steps[0].averageScore;
  const latest = data.steps[data.steps.length - 1].averageScore;
  return latest - first >= ATTEMPT_RISE_POINTS
    ? t("statisticsLibrary.takeaway.attempts", { first, latest })
    : t("statisticsLibrary.takeaway.attemptsFlat", { first, latest });
};

// ── Depth charts: modules, roleplays, learners ─────────────────

const TH = "px-3 py-2 font-medium";
const TD = "px-3 py-2";
const dash = (v: number | null, unit = "") => (v === null ? "—" : `${v}${unit}`);

// TSQ-088 Learners across modules

const MODULE_STATUS_COLOUR = {
  completed: "rgb(var(--color-tone-sage))",
  inProgress: "rgb(var(--color-primary-500))",
  notStarted: "rgb(var(--color-border-medium))",
} as const;

const LearnersAcrossModules = ({ data }: DataRendererProps<LearnersAcrossModulesData>) => {
  const { t } = useTranslation();
  if (data.learners.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.across.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-learners-across-modules">
      <div className="flex flex-wrap gap-4 text-xs text-typography-600">
        {(["completed", "inProgress", "notStarted"] as const).map(status => (
          <span key={status} className="flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ background: MODULE_STATUS_COLOUR[status] }}
            />
            {t(`statisticsLibrary.across.${status}`)}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-typography-600">
            <tr>
              <th className={TH}>{t("statisticsLibrary.across.learner")}</th>
              {data.modules.map(m => (
                <th key={m.sectionId} className={`${TH} max-w-[8rem] truncate`} title={m.title}>
                  {m.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.learners.map(learner => (
              <tr key={learner.learnerId} className="border-t border-border-light">
                <td className={`${TD} font-medium text-typography-900`}>{learner.name}</td>
                {learner.cells.map((cell, i) => (
                  <td key={data.modules[i].sectionId} className={TD}>
                    <span className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 flex-none rounded-full"
                        style={{ background: MODULE_STATUS_COLOUR[cell.status] }}
                        aria-label={t(`statisticsLibrary.across.${cell.status}`)}
                      />
                      {cell.minutes !== null && (
                        <span className="text-xs text-typography-600">
                          {t("statisticsLibrary.across.minutes", { count: cell.minutes })}
                        </span>
                      )}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.truncated && (
        <span className="text-xs text-typography-500">
          {t("statisticsLibrary.across.truncated", { count: data.learners.length })}
        </span>
      )}
    </div>
  );
};

const learnersAcrossTakeaway = (data: LearnersAcrossModulesData, t: TFunction) =>
  data.learners.length === 0
    ? null
    : t("statisticsLibrary.takeaway.across", {
        done: data.learners.filter(l => l.cells.every(c => c.status === "completed")).length,
        total: data.learners.length,
      });

// TSQ-047 Module difficulty

const levelLabel = (t: TFunction, level: ModuleDifficultyData["modules"][number]["difficulty"]) =>
  t(`statisticsLibrary.difficulty.level.${level ?? "untagged"}`);

const ModuleDifficulty = ({ data }: DataRendererProps<ModuleDifficultyData>) => {
  const { t } = useTranslation();
  if (data.modules.every(m => m.reached === 0)) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.difficulty.none")}</p>;
  }
  const col = (key: string) => t(`statisticsLibrary.difficulty.columns.${key}`);
  return (
    <div className="flex flex-col gap-4" data-testid="statistics-module-difficulty">
      {data.levels.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-typography-600">
              <tr>
                {["level", "modules", "reached", "completion", "score", "time"].map(c => (
                  <th key={c} className={TH}>
                    {col(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.levels.map(level => (
                <tr key={level.difficulty} className="border-t border-border-light">
                  <td className={`${TD} font-medium text-typography-900`}>
                    {levelLabel(t, level.difficulty)}
                  </td>
                  <td className={TD}>{level.modules}</td>
                  <td className={TD}>{level.reached}</td>
                  <td className={TD}>{dash(level.completionPercent, "%")}</td>
                  <td className={TD}>{dash(level.averageScore)}</td>
                  <td className={TD}>
                    {level.medianMinutes === null
                      ? "—"
                      : t("statisticsLibrary.across.minutes", { count: level.medianMinutes })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-typography-600">
            <tr>
              {["module", "level", "reached", "completion", "score", "attempts"].map(c => (
                <th key={c} className={TH}>
                  {col(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.modules.map(m => (
              <tr key={m.sectionId} className="border-t border-border-light">
                <td className={`${TD} font-medium text-typography-900`}>{m.title}</td>
                <td className={TD}>{levelLabel(t, m.difficulty)}</td>
                <td className={TD}>{m.reached}</td>
                <td className={TD}>{dash(m.completionPercent, "%")}</td>
                <td className={TD}>{dash(m.averageScore)}</td>
                <td className={TD}>{dash(m.averageAttempts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const moduleDifficultyTakeaway = (data: ModuleDifficultyData, t: TFunction) => {
  const easy = data.levels.find(l => l.difficulty === "easy")?.completionPercent;
  const hard = data.levels.find(l => l.difficulty === "hard")?.completionPercent;
  return easy == null || hard == null
    ? null
    : t("statisticsLibrary.takeaway.difficulty", { easy, hard });
};

// TSQ-083 Roleplay performance

const RoleplayTable = ({ data }: DataRendererProps<RoleplayTableData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.roleplays.none")}</p>;
  }
  return (
    <div className="overflow-x-auto" data-testid="statistics-roleplay-table">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-typography-600">
          <tr>
            {["roleplay", "sessions", "abandonment", "score", "rating"].map(c => (
              <th key={c} className={TH}>
                {t(`statisticsLibrary.roleplays.columns.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map(r => (
            <tr key={r.itemId} className="border-t border-border-light">
              <td className={`${TD} font-medium text-typography-900`}>{r.title}</td>
              <td className={TD}>{r.sessions}</td>
              <td className={TD}>{dash(r.abandonmentPercent, "%")}</td>
              <td className={TD}>{dash(r.averageScore)}</td>
              <td className={TD}>{dash(r.averageRating)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// TSQ-085 Score spread by roleplay

const ScoreSpread = ({ data }: DataRendererProps<ScoreSpreadData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.spread.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-score-spread">
      <span className="text-xs text-typography-500">{t("statisticsLibrary.spread.legend")}</span>
      <ul className="flex flex-col gap-3">
        {data.rows.map(r => (
          <li key={r.itemId} className="flex flex-col gap-1 text-sm">
            <span className="truncate text-typography-900" title={r.title}>
              {r.title}
            </span>
            <span className="relative h-3 rounded-md bg-background-tertiary">
              <span
                className="absolute top-0 h-3 rounded-md bg-primary-300"
                style={{ left: `${r.low}%`, width: `${Math.max(1, r.high - r.low)}%` }}
              />
              <span
                className="absolute top-[-2px] h-4 w-1 rounded bg-primary-500"
                style={{ left: `${r.typical}%` }}
              />
            </span>
            <span className="text-xs text-typography-600">
              {t("statisticsLibrary.spread.range", {
                low: r.low,
                high: r.high,
                typical: r.typical,
                count: r.sessions,
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// TSQ-086 Learner change

const TREND_COLOUR = {
  improving: "rgb(var(--color-tone-sage))",
  steady: "rgb(var(--color-border-dark))",
  declining: "rgb(var(--color-tone-alarm))",
} as const;

const LearnerChange = ({ data }: DataRendererProps<LearnerChangeData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.change.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-learner-change">
      <div className="flex flex-wrap gap-4 text-xs text-typography-600">
        {(["improving", "steady", "declining"] as const).map(trend => (
          <span key={trend} className="flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ background: TREND_COLOUR[trend] }}
            />
            {t(`statisticsLibrary.change.${trend}`)} {data.counts[trend]}
          </span>
        ))}
      </div>
      <ul className="flex flex-col gap-2">
        {data.rows.map(r => (
          <li key={r.learnerId} className="flex items-center gap-3 text-sm">
            <span className="w-36 flex-none truncate text-typography-900" title={r.name}>
              {r.name}
            </span>
            <span className="relative h-3 flex-1 rounded-md bg-background-tertiary">
              <span
                className="absolute top-0 h-3 rounded-md opacity-40"
                style={{
                  left: `${Math.min(r.first, r.latest)}%`,
                  width: `${Math.max(1, Math.abs(r.latest - r.first))}%`,
                  background: TREND_COLOUR[r.trend],
                }}
              />
              <span
                className="absolute top-[-2px] h-4 w-1 rounded"
                style={{ left: `${r.latest}%`, background: TREND_COLOUR[r.trend] }}
              />
            </span>
            <span className="w-24 flex-none text-right text-xs text-typography-600">
              {t("statisticsLibrary.change.line", { first: r.first, latest: r.latest })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const learnerChangeTakeaway = (data: LearnerChangeData, t: TFunction) =>
  data.rows.length === 0 ? null : t("statisticsLibrary.takeaway.change", data.counts);

// TSQ-036 and TSQ-084 Skill grids

const gridShade = (level: number) => {
  const share = Math.min(1, Math.max(0, (level - 1) / 3));
  return `rgba(42, 93, 176, ${0.12 + share * 0.7})`;
};

const SkillGrid = ({ data }: DataRendererProps<SkillGridData>) => {
  const { t, i18n } = useTranslation();
  if (data.cells.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.grid.none")}</p>;
  }
  const label = (skill: string) =>
    i18n.exists(`statisticsLibrary.skills.names.${skill}`)
      ? t(`statisticsLibrary.skills.names.${skill}`)
      : humaniseType(skill);
  const cell = (rowId: string, skill: string) =>
    data.cells.find(c => c.rowId === rowId && c.skill === skill);
  return (
    <div className="flex flex-col gap-2" data-testid="statistics-skill-grid">
      <span className="text-xs text-typography-500">{t("statisticsLibrary.grid.legend")}</span>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-typography-600">
            <tr>
              <th className={TH} />
              {data.skills.map(skill => (
                <th key={skill} className={TH}>
                  {label(skill)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map(row => (
              <tr key={row.id} className="border-t border-border-light">
                <td className={`${TD} font-medium text-typography-900`}>{row.title}</td>
                {data.skills.map(skill => {
                  const c = cell(row.id, skill);
                  return (
                    <td
                      key={skill}
                      className={`${TD} text-center`}
                      style={c ? { background: gridShade(c.level) } : undefined}
                      title={c ? String(c.learners) : undefined}
                    >
                      {c ? c.level.toFixed(1) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// TSQ-066 Behaviours against the group

const BehavioursAgainstGroup = ({ data }: DataRendererProps<BehavioursAgainstGroupData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return (
      <p className="text-sm text-typography-600">{t("statisticsLibrary.behaviourGroup.none")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-3" data-testid="statistics-behaviours-group">
      <div className="flex flex-wrap gap-4 text-xs text-typography-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-primary-500" />
          {t("statisticsLibrary.behaviourGroup.learner")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-border-medium" />
          {t("statisticsLibrary.behaviourGroup.group")}
        </span>
      </div>
      <ul className="flex flex-col gap-4">
        {data.rows.map(row => (
          <li key={row.code} className="flex flex-col gap-1 text-sm">
            <span className="text-typography-900">{row.text}</span>
            {[
              {
                key: "learner",
                value: row.learnerPercent,
                colour: "rgb(var(--color-primary-500))",
              },
              { key: "group", value: row.groupPercent, colour: "rgb(var(--color-border-medium))" },
            ].map(bar => (
              <span key={bar.key} className="flex items-center gap-2">
                <span className="h-2.5 flex-1 rounded-md bg-background-tertiary">
                  <span
                    className="block h-2.5 rounded-md"
                    style={{ width: `${bar.value}%`, background: bar.colour }}
                  />
                </span>
                <span className="w-10 flex-none text-right text-xs text-typography-600">
                  {bar.value}%
                </span>
              </span>
            ))}
          </li>
        ))}
      </ul>
      <span className="text-xs text-typography-500">
        {t("statisticsLibrary.behaviourGroup.slices", { count: data.learnerSlices })}
      </span>
    </div>
  );
};

const behavioursGroupTakeaway = (data: BehavioursAgainstGroupData, t: TFunction) => {
  const top = data.rows[0];
  return top
    ? t("statisticsLibrary.takeaway.behaviourGroup", {
        text: shorten(top.text, 60),
        learner: top.learnerPercent,
        group: top.groupPercent,
      })
    : null;
};

// TSQ-070 Sessions waiting for review

const SessionsWaiting = ({ data }: DataRendererProps<SessionsWaitingData>) => {
  const { t, i18n } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.waiting.none")}</p>;
  }
  return (
    <div className="flex flex-col gap-2" data-testid="statistics-sessions-waiting">
      <span className="text-sm text-typography-700">
        {t("statisticsLibrary.waiting.total", { count: data.total })}
      </span>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-typography-600">
            <tr>
              {["scenario", "learner", "completed", "waiting"].map(c => (
                <th key={c} className={TH}>
                  {t(`statisticsLibrary.waiting.columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map(r => (
              <tr key={r.sessionId} className="border-t border-border-light">
                <td className={`${TD} font-medium text-typography-900`}>{r.scenarioTitle}</td>
                <td className={TD}>{r.learnerName}</td>
                <td className={TD}>
                  {new Date(r.completedAt).toLocaleDateString(i18n.language, {
                    day: "numeric",
                    month: "short",
                  })}
                </td>
                <td className={TD}>
                  {t("statisticsLibrary.waiting.days", { count: r.daysWaiting })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const sessionsWaitingTakeaway = (data: SessionsWaitingData, t: TFunction) =>
  data.rows[0] ? t("statisticsLibrary.takeaway.waiting", { days: data.rows[0].daysWaiting }) : null;

// TSQ-044 Later cohorts against earlier

const Cohorts = ({ data }: DataRendererProps<CohortsData>) => {
  const { t, i18n } = useTranslation();
  if (data.rows.length === 0) {
    return <p className="text-sm text-typography-600">{t("statisticsLibrary.cohorts.none")}</p>;
  }
  return (
    <div className="overflow-x-auto" data-testid="statistics-cohorts">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-typography-600">
          <tr>
            {["start", "size", "completed", "score"].map(c => (
              <th key={c} className={TH}>
                {t(`statisticsLibrary.cohorts.columns.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map(r => (
            <tr key={r.start} className="border-t border-border-light">
              <td className={`${TD} font-medium text-typography-900`}>
                {new Date(r.start).toLocaleDateString(i18n.language, {
                  month: "short",
                  year: "numeric",
                })}
              </td>
              <td className={TD}>{r.size}</td>
              <td className={TD}>{r.completedPercent}%</td>
              <td className={TD}>{dash(r.averageScore)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const cohortsTakeaway = (data: CohortsData, t: TFunction) =>
  data.rows.length < 2
    ? null
    : t("statisticsLibrary.takeaway.cohorts", {
        latest: data.rows[data.rows.length - 1].completedPercent,
        first: data.rows[0].completedPercent,
      });

// ── TSQ-041 Course facts ───────────────────────────────────────

const courseFactsTakeaway = (data: MeasuresData, t: TFunction) => {
  const canTake = measureValue(data, "canTake");
  return canTake === 0
    ? t("statisticsLibrary.takeaway.courseFactsNone")
    : t("statisticsLibrary.takeaway.courseFactsAudience", {
        completed: measureValue(data, "completed"),
        notStarted: measureValue(data, "notStarted"),
        count: canTake,
      });
};

// ── TSQ-064 Progress in each course ────────────────────────────

const STATUS_COLOUR: Record<LearnerCoursesData["rows"][number]["status"], string> = {
  completed: "rgb(var(--color-tone-sage))",
  inProgress: "rgb(var(--color-primary-500))",
  notStarted: "rgb(var(--color-border-dark))",
};

const LearnerCourses = ({ data }: DataRendererProps<LearnerCoursesData>) => {
  const { t } = useTranslation();
  if (data.rows.length === 0) {
    return (
      <p className="text-sm text-typography-600">{t("statisticsLibrary.learnerCourses.none")}</p>
    );
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="statistics-learner-courses">
      {data.rows.map(row => {
        const percent =
          row.totalItems > 0 ? Math.round((row.completedItems / row.totalItems) * 100) : 0;
        return (
          <li key={row.courseId} className="flex flex-col gap-1 text-sm">
            <span className="flex items-center justify-between gap-3">
              <span className="truncate text-typography-900" title={row.title}>
                {row.title}
              </span>
              <span className="flex-none text-typography-600">
                {t(`statisticsLibrary.learnerCourses.status.${row.status}`)} ·{" "}
                {t("statisticsLibrary.learnerCourses.items", {
                  done: row.completedItems,
                  total: row.totalItems,
                })}
              </span>
            </span>
            <span className="h-3 rounded-md bg-background-tertiary">
              <span
                className="block h-3 rounded-md"
                style={{ width: `${percent}%`, background: STATUS_COLOUR[row.status] }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
};

const learnerCoursesTakeaway = (data: LearnerCoursesData, t: TFunction) =>
  data.rows.length > 0
    ? t("statisticsLibrary.takeaway.learnerCourses", {
        done: data.rows.filter(r => r.status === "completed").length,
        total: data.rows.length,
      })
    : null;

// TSQ-089 Completion by learner

/** Rows shown before "Show all". */
const COURSE_LEARNER_PREVIEW = 10;

const csvCell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const itemsPercent = (done: number, total: number) =>
  total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

/** Under an hour in minutes, under two days in hours, otherwise in days. */
const moduleDuration = (minutes: number, t: TFunction): string => {
  if (minutes < 60)
    return t("statisticsLibrary.courseLearners.duration.minutes", { count: minutes });
  if (minutes < 48 * 60) {
    return t("statisticsLibrary.courseLearners.duration.hours", {
      value: Math.round((minutes / 60) * 10) / 10,
    });
  }
  return t("statisticsLibrary.courseLearners.duration.days", {
    count: Math.round(minutes / (24 * 60)),
  });
};

type CourseLearnerRow = CourseLearnersData["rows"][number];
/** Where a learner is on the course, each learner in exactly one. */
type CourseLearnerState = "notStarted" | "stalled" | "inProgress" | "completed";
const COURSE_LEARNER_STATES: CourseLearnerState[] = [
  "notStarted",
  "stalled",
  "inProgress",
  "completed",
];
const learnerState = (r: CourseLearnerRow): CourseLearnerState =>
  r.status === "inProgress" && r.stalled ? "stalled" : r.status;
/** A link's `show` (as the API and For you write it) to the chip it opens on. */
const SHOW_TO_STATE: Record<string, CourseLearnerState> = {
  not_started: "notStarted",
  stalled: "stalled",
  in_progress: "inProgress",
  completed: "completed",
};
const STATE_COLOUR: Record<CourseLearnerState, string> = {
  completed: "rgb(var(--color-tone-sage))",
  inProgress: "rgb(var(--color-primary-500))",
  stalled: "#b4490a",
  notStarted: "rgb(var(--color-border-dark))",
};

const CourseLearners = ({ data }: DataRendererProps<CourseLearnersData>) => {
  const { t, i18n } = useTranslation();
  const show = useShowFor("TSQ-089");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [state, setState] = useState<CourseLearnerState | "all">(
    (show && SHOW_TO_STATE[show]) || "all",
  );
  // A later link to this card (another course, other rows) narrows it again.
  useEffect(() => {
    if (show && SHOW_TO_STATE[show]) setState(SHOW_TO_STATE[show]);
  }, [show]);
  const [copied, setCopied] = useState(false);
  const [openTimes, setOpenTimes] = useState<Set<number>>(new Set());
  const modules = data.modules ?? [];
  const toggleTimes = (learnerId: number) =>
    setOpenTimes(prev => {
      const next = new Set(prev);
      if (next.has(learnerId)) next.delete(learnerId);
      else next.add(learnerId);
      return next;
    });
  if (data.rows.length === 0) {
    return (
      <p className="text-sm text-typography-600">{t("statisticsLibrary.courseLearners.none")}</p>
    );
  }
  const needle = search.trim().toLowerCase();
  const counts = COURSE_LEARNER_STATES.reduce(
    (acc, s) => ({ ...acc, [s]: data.rows.filter(r => learnerState(r) === s).length }),
    {} as Record<CourseLearnerState, number>,
  );
  const matching = data.rows.filter(
    r =>
      (state === "all" || learnerState(r) === state) &&
      (!needle ||
        r.name.toLowerCase().includes(needle) ||
        (r.email ?? "").toLowerCase().includes(needle)),
  );
  const shown = showAll ? matching : matching.slice(0, COURSE_LEARNER_PREVIEW);
  const date = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(i18n.language, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "—";
  const status = (r: CourseLearnerRow) =>
    t(`statisticsLibrary.courseLearners.state.${learnerState(r)}`);

  // The emails of the learners listed now, for a follow-up message.
  const onCopyEmails = async () => {
    const emails = [...new Set(matching.map(r => r.email).filter(Boolean))];
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const onDownload = () => {
    const isoDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "");
    const header = [
      t("statisticsLibrary.courseLearners.columns.learner"),
      t("statisticsLibrary.courseLearners.columns.email"),
      t("statisticsLibrary.courseLearners.columns.status"),
      t("statisticsLibrary.courseLearners.columns.inTheirList"),
      t("statisticsLibrary.courseLearners.columns.itemsDone"),
      t("statisticsLibrary.courseLearners.columns.itemsTotal"),
      t("statisticsLibrary.courseLearners.columns.percent"),
      t("statisticsLibrary.courseLearners.columns.modulesDone"),
      t("statisticsLibrary.courseLearners.columns.modulesTotal"),
      t("statisticsLibrary.courseLearners.columns.nowOn"),
      t("statisticsLibrary.courseLearners.columns.completedOn"),
      t("statisticsLibrary.courseLearners.columns.lastActive"),
      ...modules.map(m =>
        t("statisticsLibrary.courseLearners.columns.moduleMinutes", { module: m.title }),
      ),
    ];
    // What is listed: the chip and search a person set are what they download.
    const lines = matching.map(r =>
      [
        r.name,
        r.email,
        status(r),
        r.enrolled
          ? t("statisticsLibrary.courseLearners.yes")
          : t("statisticsLibrary.courseLearners.no"),
        r.completedItems,
        r.totalItems,
        itemsPercent(r.completedItems, r.totalItems),
        r.modulesDone,
        r.modulesTotal,
        r.currentModule ?? "",
        isoDate(r.completedAt),
        isoDate(r.lastActivityAt),
        ...modules.map((_, i) => r.moduleTimes?.[i]?.minutes ?? ""),
      ]
        .map(csvCell)
        .join(","),
    );
    const csv = [header.map(csvCell).join(","), ...lines].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "course-completion-by-learner.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="statistics-course-learners">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t("statisticsLibrary.courseLearners.filterBy")}
      >
        {(["all", ...COURSE_LEARNER_STATES] as const).map(s => (
          <button
            key={s}
            type="button"
            aria-pressed={state === s}
            onClick={() => {
              setState(s);
              setShowAll(false);
            }}
            className={`flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm ${
              state === s
                ? "border-primary-500 bg-primary-50 font-medium text-primary-700"
                : "border-border-light bg-white text-typography-700"
            }`}
            data-testid={`statistics-course-learners-state-${s}`}
          >
            {s !== "all" && (
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: STATE_COLOUR[s] }}
                aria-hidden="true"
              />
            )}
            {s === "all"
              ? t("statisticsLibrary.courseLearners.allStates", { count: data.rows.length })
              : t(`statisticsLibrary.courseLearners.stateCount.${s}`, { count: counts[s] })}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex max-w-xs flex-1 flex-col gap-1 text-xs text-typography-600">
          {t("statisticsLibrary.table.search")}
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t("statisticsLibrary.courseLearners.searchNameOrEmail")}
            className="min-h-11 rounded border border-border-light px-3 text-sm text-typography-900"
            data-testid="statistics-course-learners-search"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCopyEmails}
            disabled={matching.length === 0}
            className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium text-typography-900 disabled:opacity-50"
            data-testid="statistics-course-learners-copy"
          >
            {copied
              ? t("statisticsLibrary.courseLearners.copied")
              : t("statisticsLibrary.courseLearners.copyEmails", { count: matching.length })}
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={matching.length === 0}
            className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium text-typography-900 disabled:opacity-50"
            data-testid="statistics-course-learners-download"
          >
            {t("statisticsLibrary.courseLearners.download")}
          </button>
        </div>
      </div>
      {matching.length === 0 ? (
        <p className="text-sm text-typography-600">
          {needle
            ? t("statisticsLibrary.courseLearners.noMatch", { search: search.trim() })
            : t("statisticsLibrary.courseLearners.noneInState")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="text-xs text-typography-600">
              <tr>
                {[
                  "learner",
                  "status",
                  "progress",
                  "modules",
                  "nowOn",
                  "completedOn",
                  "lastActive",
                  ...(modules.length > 0 ? ["times"] : []),
                ].map(c => (
                  <th key={c} className={TH}>
                    {t(`statisticsLibrary.courseLearners.columns.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => {
                const percent = itemsPercent(r.completedItems, r.totalItems);
                const timesOpen = openTimes.has(r.learnerId);
                return (
                  <Fragment key={r.learnerId}>
                    <tr className="border-t border-border-light">
                      <td className={TD}>
                        <span className="block font-medium text-typography-900">{r.name}</span>
                        {r.email && r.email !== r.name && (
                          <span className="block text-xs text-typography-500">{r.email}</span>
                        )}
                      </td>
                      <td className={TD}>
                        <span className="flex items-center gap-2">
                          <span
                            className="inline-block h-3 w-3 flex-none rounded-full"
                            style={{ background: STATE_COLOUR[learnerState(r)] }}
                            aria-hidden="true"
                          />
                          <span>
                            {status(r)}
                            {r.status === "notStarted" && (
                              <span className="block text-xs text-typography-500">
                                {r.enrolled
                                  ? t("statisticsLibrary.courseLearners.pressedStart")
                                  : t("statisticsLibrary.courseLearners.notInList")}
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className={TD}>
                        <span className="flex min-w-[160px] items-center gap-2">
                          <span className="h-2 flex-1 rounded-md bg-background-tertiary">
                            <span
                              className="block h-2 rounded-md"
                              style={{
                                width: `${percent}%`,
                                background: STATE_COLOUR[learnerState(r)],
                              }}
                            />
                          </span>
                          <span className="flex-none text-xs text-typography-600">
                            {t("statisticsLibrary.courseLearners.items", {
                              done: r.completedItems,
                              total: r.totalItems,
                              percent,
                            })}
                          </span>
                        </span>
                      </td>
                      <td className={TD}>
                        {r.modulesTotal > 0
                          ? t("statisticsLibrary.courseLearners.modules", {
                              done: r.modulesDone,
                              total: r.modulesTotal,
                            })
                          : "—"}
                      </td>
                      <td className={`${TD} max-w-[14rem]`}>
                        <span className="block truncate" title={r.currentModule ?? undefined}>
                          {r.currentModule ?? "—"}
                        </span>
                      </td>
                      <td className={TD}>{date(r.completedAt)}</td>
                      <td className={TD}>{date(r.lastActivityAt)}</td>
                      {modules.length > 0 && (
                        <td className={TD}>
                          <button
                            type="button"
                            onClick={() => toggleTimes(r.learnerId)}
                            aria-expanded={timesOpen}
                            aria-label={t("statisticsLibrary.courseLearners.showTimesFor", {
                              name: r.name,
                            })}
                            className="min-h-11 rounded border border-border-light bg-white px-3 text-sm font-medium text-typography-900"
                            data-testid="statistics-course-learners-times-toggle"
                          >
                            {timesOpen
                              ? t("statisticsLibrary.courseLearners.hideTimes")
                              : t("statisticsLibrary.courseLearners.showTimes")}
                          </button>
                        </td>
                      )}
                    </tr>
                    {timesOpen && (
                      <tr data-testid="statistics-course-learners-times">
                        <td colSpan={8} className="bg-background-secondary px-3 pb-3 pt-2">
                          <ol className="flex flex-wrap gap-2">
                            {modules.map((m, i) => {
                              const cell = r.moduleTimes?.[i] ?? {
                                status: "notStarted" as const,
                                minutes: null,
                              };
                              return (
                                <li
                                  key={m.sectionId}
                                  className="flex max-w-[18rem] items-center gap-2 rounded border border-border-light bg-white px-3 py-2 text-xs"
                                >
                                  <span
                                    className="inline-block h-2.5 w-2.5 flex-none rounded-full"
                                    style={{ background: STATUS_COLOUR[cell.status] }}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate text-typography-900" title={m.title}>
                                    {m.title}
                                  </span>
                                  <span className="flex-none text-typography-600">
                                    {cell.status === "completed" && cell.minutes !== null
                                      ? moduleDuration(cell.minutes, t)
                                      : t(`statisticsLibrary.across.${cell.status}`)}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                          <p className="mt-2 text-xs text-typography-500">
                            {t("statisticsLibrary.courseLearners.timeNote")}
                          </p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-typography-500">
        <span>
          {data.truncated &&
            t("statisticsLibrary.courseLearners.truncated", { count: data.rows.length })}
        </span>
        {matching.length > COURSE_LEARNER_PREVIEW && (
          <button
            type="button"
            onClick={() => setShowAll(v => !v)}
            className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium text-typography-900"
            data-testid="statistics-course-learners-toggle"
          >
            {showAll
              ? t("statisticsLibrary.courseLearners.showFewer")
              : t("statisticsLibrary.courseLearners.showAll", { count: matching.length })}
          </button>
        )}
      </div>
    </div>
  );
};

const courseLearnersTakeaway = (data: CourseLearnersData, t: TFunction) =>
  data.rows.length === 0
    ? null
    : t("statisticsLibrary.takeaway.courseLearnersAudience", {
        count: data.rows.length,
        done: data.rows.filter(r => learnerState(r) === "completed").length,
        inProgress: data.rows.filter(r => learnerState(r) === "inProgress").length,
        stalled: data.rows.filter(r => learnerState(r) === "stalled").length,
        notStarted: data.rows.filter(r => learnerState(r) === "notStarted").length,
      });

// ── Pinned cards ───────────────────────────────────────────────

/** "9 more than the previous period", with whether that is good news. */
const pinChange = (
  now: number,
  before: number | undefined,
  higherIsBetter: boolean,
  t: TFunction,
): PinSummary["change"] => {
  if (before === undefined) return null;
  const diff = now - before;
  if (diff === 0) return { text: t("statisticsLibrary.headline.changeSame"), tone: "same" };
  const good = higherIsBetter ? diff > 0 : diff < 0;
  return {
    text:
      diff > 0
        ? t("statisticsLibrary.headline.changeUp", { count: diff })
        : t("statisticsLibrary.headline.changeDown", { count: -diff }),
    tone: good ? "good" : "bad",
  };
};

const pinHeadline = (data: HeadlineNumbersData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.activeLearners"),
  value: data.activeUsers.toLocaleString(),
  caption: t("statisticsLibrary.pins.captions.ofLearners", { total: data.totalRegisteredLearners }),
  change: data.previous ? pinChange(data.activeUsers, data.previous.activeUsers, true, t) : null,
});

const pinUsage = (data: UsageOverTimeData, t: TFunction): PinSummary | null => {
  const series = data.activeUsers.map(point => point.count);
  if (series.length === 0) return null;
  const last = series[series.length - 1];
  return {
    label: t("statisticsLibrary.pins.labels.activeLearners"),
    value: last.toLocaleString(),
    caption: t("statisticsLibrary.pins.captions.thisWeek"),
    change: series.length > 1 ? pinChange(last, series[series.length - 2], true, t) : null,
    series,
  };
};

const pinLearnerStatus = (data: LearnerStatusCountsData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.activeNow"),
  value: data.counts.active.toLocaleString(),
  caption: t("statisticsLibrary.pins.captions.ofLearners", { total: data.total }),
});

const pinAttention = (data: AttentionLearnersData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.needAttention"),
  value: data.total.toLocaleString(),
  caption: t("statisticsLibrary.pins.captions.learners"),
});

const pinReviews = (data: ReviewCoverageData, t: TFunction): PinSummary | null =>
  data.completedSessions === 0
    ? null
    : {
        label: t("statisticsLibrary.pins.labels.sessionsReviewed"),
        value: `${Math.round((data.reviewedSessions / data.completedSessions) * 100)}%`,
        caption: t("statisticsLibrary.pins.captions.reviewed", {
          reviewed: data.reviewedSessions,
          completed: data.completedSessions,
        }),
      };

const pinRatings = (data: RatingsData, t: TFunction): PinSummary | null =>
  data.average === null
    ? null
    : {
        label: t("statisticsLibrary.pins.labels.averageRating"),
        value: data.average.toFixed(1),
        caption: t("statisticsLibrary.pins.captions.ratings", { count: data.count }),
      };

const pinScores = (data: ScoreDistributionData, t: TFunction): PinSummary | null =>
  data.median === null
    ? null
    : {
        label: t("statisticsLibrary.pins.labels.typicalScore"),
        value: String(data.median),
        caption: t("statisticsLibrary.pins.captions.sessions", { count: data.sessions }),
      };

const pinCoursesLive = (data: MeasuresData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.liveCourses"),
  value: String(measureValue(data, "live")),
  caption: t("statisticsLibrary.pins.captions.ofCourses", {
    courses: measureValue(data, "courses"),
  }),
});

const pinLearnersOnCourses = (data: MeasuresData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.learnersWithCourses"),
  value: String(measureValue(data, "learnersWithCourses")),
  caption: t("statisticsLibrary.pins.captions.notStartedAny", {
    count: measureValue(data, "notStartedAny"),
  }),
});

const pinCoursesInUse = (data: CoursesInUseData, t: TFunction): PinSummary => ({
  label: t("statisticsLibrary.pins.labels.coursesInUse"),
  value: String(data.inUse),
  caption: t("statisticsLibrary.pins.captions.ofCourses", { courses: data.total }),
});

export const CHART_RENDERERS: Record<string, ChartRenderer> = {
  "TSQ-001": { kind: "data", Component: HeadlineNumbers, bare: true, pin: pinHeadline },
  "TSQ-002": { kind: "data", Component: UsageOverTime, takeaway: usageTakeaway, pin: pinUsage },
  "TSQ-003": { kind: "data", Component: MostUsedSimulations, takeaway: mostUsedTakeaway },
  "TSQ-005": { kind: "data", Component: PracticeHeatmap, takeaway: practiceHeatmapTakeaway },
  "TSQ-006": { kind: "data", Component: SessionLength, takeaway: sessionLengthTakeaway },
  "TSQ-011": { kind: "data", Component: Activation, takeaway: activationTakeaway },
  "TSQ-012": { kind: "data", Component: Regularity, takeaway: regularityTakeaway },
  "TSQ-018": { kind: "data", Component: ItemFormats, takeaway: makeItemFormatsTakeaway() },
  "TSQ-019": { kind: "data", Component: QuizPass, takeaway: quizPassTakeaway },
  "TSQ-024": { kind: "data", Component: SkillChange, takeaway: skillChangeTakeaway },
  "TSQ-041": { kind: "data", Component: Measures, takeaway: courseFactsTakeaway },
  "TSQ-064": { kind: "data", Component: LearnerCourses, takeaway: learnerCoursesTakeaway },
  "TSQ-043": { kind: "data", Component: TimeToFinish, takeaway: timeToFinishTakeaway },
  "TSQ-045": { kind: "data", Component: ModuleFunnel, takeaway: moduleFunnelTakeaway },
  "TSQ-046": { kind: "data", Component: ModuleTime, takeaway: moduleTimeTakeaway },
  "TSQ-053": { kind: "data", Component: RoleplayAttempts, takeaway: roleplayAttemptsTakeaway },
  "TSQ-063": { kind: "data", Component: Measures, takeaway: practiceRhythmTakeaway },
  "TSQ-065": { kind: "data", Component: SkillTrend, takeaway: skillTrendTakeaway },
  "TSQ-088": { kind: "data", Component: LearnersAcrossModules, takeaway: learnersAcrossTakeaway },
  "TSQ-089": { kind: "data", Component: CourseLearners, takeaway: courseLearnersTakeaway },
  "TSQ-047": { kind: "data", Component: ModuleDifficulty, takeaway: moduleDifficultyTakeaway },
  "TSQ-083": { kind: "data", Component: RoleplayTable },
  "TSQ-085": { kind: "data", Component: ScoreSpread },
  "TSQ-086": { kind: "data", Component: LearnerChange, takeaway: learnerChangeTakeaway },
  "TSQ-036": { kind: "data", Component: SkillGrid },
  "TSQ-084": { kind: "data", Component: SkillGrid },
  "TSQ-066": { kind: "data", Component: BehavioursAgainstGroup, takeaway: behavioursGroupTakeaway },
  "TSQ-070": { kind: "data", Component: SessionsWaiting, takeaway: sessionsWaitingTakeaway },
  "TSQ-044": { kind: "data", Component: Cohorts, takeaway: cohortsTakeaway },
  "TSQ-034": { kind: "data", Component: Measures },
  "TSQ-062": { kind: "data", Component: Measures },
  "TSQ-087": { kind: "data", Component: Measures },
  "TSQ-049": { kind: "data", Component: NewCharacter, takeaway: newCharacterTakeaway },
  "TSQ-050": { kind: "data", Component: HelpfulBehaviours, takeaway: helpfulBehavioursTakeaway },
  "TSQ-051": { kind: "data", Component: UnhelpfulTrend, takeaway: unhelpfulTakeaway },
  "TSQ-055": { kind: "data", Component: ScoreByAttempt, takeaway: scoreByAttemptTakeaway },
  "TSQ-038": {
    kind: "data",
    Component: Measures,
    takeaway: coursesByStatusTakeaway,
    pin: pinCoursesLive,
  },
  "TSQ-039": {
    kind: "data",
    Component: Measures,
    takeaway: participationTakeaway,
    pin: pinLearnersOnCourses,
  },
  "TSQ-042": { kind: "data", Component: CoursePerformance, takeaway: coursePerformanceTakeaway },
  "TSQ-007": {
    kind: "data",
    Component: LearnerStatus,
    takeaway: learnerStatusTakeaway,
    pin: pinLearnerStatus,
  },
  "TSQ-008": { kind: "data", Component: TopLearners, takeaway: topLearnersTakeaway },
  "TSQ-009": { kind: "self", Component: LearnerTable },
  "TSQ-013": { kind: "self", Component: CourseTable },
  "TSQ-014": {
    kind: "data",
    Component: CoursesInUse,
    takeaway: coursesInUseTakeaway,
    pin: pinCoursesInUse,
  },
  "TSQ-015": { kind: "data", Component: StalledCourses, takeaway: stalledTakeaway },
  "TSQ-016": { kind: "data", Component: NotStartedCourses, takeaway: notStartedTakeaway },
  "TSQ-017": { kind: "data", Component: CourseFunnel, takeaway: courseFunnelTakeaway },
  "TSQ-020": {
    kind: "data",
    Component: ScoreDistribution,
    takeaway: scoreDistributionTakeaway,
    pin: pinScores,
  },
  "TSQ-021": { kind: "data", Component: LearnerTrends, takeaway: learnerTrendsTakeaway },
  "TSQ-022": { kind: "data", Component: ScenarioScores, takeaway: scenarioScoresTakeaway },
  "TSQ-026": { kind: "data", Component: Ratings, takeaway: ratingsTakeaway, pin: pinRatings },
  "TSQ-027": {
    kind: "data",
    Component: ReviewCoverage,
    takeaway: reviewCoverageTakeaway,
    pin: pinReviews,
  },
  "TSQ-023": {
    kind: "data",
    Component: AttentionLearners,
    takeaway: attentionTakeaway,
    pin: pinAttention,
  },
};
