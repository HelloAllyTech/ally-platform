import { FunctionComponent, ReactNode, useEffect, useState } from "react";

import { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import {
  useGetStatisticsChartQuery,
  useGetStatisticsScopeOptionsQuery,
  useLazyGetStatisticsChartQuery,
} from "@api";
import {
  COURSE_STATES,
  LEARNER_USAGE_STATUSES,
  type CourseState,
  type GetStatisticsChartRequest,
  type LearnerTableData,
  type LearnerUsageRow,
  type LearnerUsageSortField,
  type LearnerUsageStatus,
  type OrganizationMetricsRange,
  type StatisticsChartEntry,
} from "@types";

import { useShowFor } from "./navigation";
import { StatCard } from "./StatCard";
import { STATUS_STYLE } from "./statusStyle";

/** Rows on one page of the table. */
const PAGE_SIZE = 25;
/** The most rows the API returns at once; a download reads page after page of these. */
const DOWNLOAD_PAGE = 200;
/** Days a person can pick for "inactive for at least". */
const INACTIVE_DAY_CHOICES = [7, 14, 30, 60, 90];

/** One condition a person stacked on the table, besides status and search. */
type Condition =
  | { kind: "course"; courseId: string; states: CourseState[] }
  | { kind: "inactive"; days: number }
  | { kind: "sessions"; min?: number; max?: number };

/** The columns a person can sort by, in the order they appear. */
const SORTABLE: Array<{
  field: LearnerUsageSortField;
  labelKey: string;
  firstOrder: "ASC" | "DESC";
}> = [
  { field: "name", labelKey: "statisticsLibrary.table.learner", firstOrder: "ASC" },
  { field: "status", labelKey: "statisticsLibrary.table.status", firstOrder: "ASC" },
  { field: "lastActivityAt", labelKey: "statisticsLibrary.table.lastActive", firstOrder: "ASC" },
  {
    field: "roleplaySessionsCompleted",
    labelKey: "statisticsLibrary.table.sessions",
    firstOrder: "DESC",
  },
  {
    field: "coursesCompleted",
    labelKey: "statisticsLibrary.table.coursesCompleted",
    firstOrder: "DESC",
  },
];

const fmtDays = (days: number | null, t: TFunction): string => {
  if (days == null) return t("statisticsLibrary.learnerFilters.never");
  if (days <= 0) return t("organizationMetrics.learnerUsage.today");
  return t("organizationMetrics.learnerUsage.daysAgo", { count: days });
};

const csvCell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** `show` from a link ("dormant,never_started") to the statuses it names. */
const statusesFrom = (show: string | undefined): LearnerUsageStatus[] =>
  (show ?? "")
    .split(",")
    .filter((s): s is LearnerUsageStatus =>
      (LEARNER_USAGE_STATUSES as readonly string[]).includes(s),
    );

/** The conditions, as the chart endpoint takes them. A second condition of a kind replaces the first. */
const conditionParams = (conditions: Condition[]): Partial<GetStatisticsChartRequest> => {
  const out: Partial<GetStatisticsChartRequest> = {};
  conditions.forEach(c => {
    if (c.kind === "course") {
      out.filterCourseId = c.courseId;
      out.courseState = c.states.length ? c.states.join(",") : undefined;
    } else if (c.kind === "inactive") {
      out.inactiveDays = c.days;
    } else {
      out.sessionsMin = c.min;
      out.sessionsMax = c.max;
    }
  });
  return out;
};

const Chip = ({
  children,
  onRemove,
  removeLabel,
}: {
  children: ReactNode;
  onRemove: () => void;
  removeLabel: string;
}) => (
  <span className="flex min-h-9 items-center gap-1 rounded-full border border-primary-500 bg-primary-50 pl-3 text-sm text-primary-700">
    {children}
    <button
      type="button"
      onClick={onRemove}
      aria-label={removeLabel}
      className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-primary-100"
    >
      &times;
    </button>
  </span>
);

/** The form for one new condition; adds it and closes. */
const AddCondition: FunctionComponent<{
  onAdd: (condition: Condition) => void;
  onCancel: () => void;
}> = ({ onAdd, onCancel }) => {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Condition["kind"]>("course");
  const [courseId, setCourseId] = useState("");
  const [states, setStates] = useState<CourseState[]>(["not_started"]);
  const [days, setDays] = useState(30);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const { data: courses } = useGetStatisticsScopeOptionsQuery({ kind: "course" });

  const field = "min-h-11 rounded border border-border-light bg-white px-3 text-sm";
  const toNumber = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)));
  const ready =
    kind === "course" ? !!courseId : kind === "sessions" ? min !== "" || max !== "" : true;

  const add = () => {
    if (kind === "course") onAdd({ kind, courseId, states });
    else if (kind === "inactive") onAdd({ kind, days });
    else onAdd({ kind, min: toNumber(min), max: toNumber(max) });
  };

  return (
    <div
      className="flex flex-col gap-3 rounded border border-border-light bg-background-secondary p-3"
      data-testid="statistics-learner-add-filter-form"
    >
      <label className="flex flex-col gap-1 text-xs text-typography-600">
        {t("statisticsLibrary.learnerFilters.which")}
        <select
          value={kind}
          onChange={e => setKind(e.target.value as Condition["kind"])}
          className={field}
          data-testid="statistics-learner-filter-kind"
        >
          <option value="course">{t("statisticsLibrary.learnerFilters.kind.course")}</option>
          <option value="inactive">{t("statisticsLibrary.learnerFilters.kind.inactive")}</option>
          <option value="sessions">{t("statisticsLibrary.learnerFilters.kind.sessions")}</option>
        </select>
      </label>

      {kind === "course" && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-xs text-typography-600">
            {t("statisticsLibrary.learnerFilters.course")}
            <select
              value={courseId}
              onChange={e => setCourseId(e.target.value)}
              className={field}
              data-testid="statistics-learner-filter-course"
            >
              <option value="">{t("statisticsLibrary.learnerFilters.pickCourse")}</option>
              {(courses ?? []).map(c => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <legend className="mb-1 text-xs text-typography-600">
              {t("statisticsLibrary.learnerFilters.whereOnIt")}
            </legend>
            {COURSE_STATES.map(s => (
              <label key={s} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={states.includes(s)}
                  onChange={e =>
                    setStates(prev => (e.target.checked ? [...prev, s] : prev.filter(x => x !== s)))
                  }
                  data-testid={`statistics-learner-filter-state-${s}`}
                />
                {t(`statisticsLibrary.learnerFilters.state.${s}`)}
              </label>
            ))}
          </fieldset>
        </div>
      )}

      {kind === "inactive" && (
        <label className="flex flex-col gap-1 text-xs text-typography-600">
          {t("statisticsLibrary.learnerFilters.inactiveFor")}
          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className={field}
            data-testid="statistics-learner-filter-days"
          >
            {INACTIVE_DAY_CHOICES.map(d => (
              <option key={d} value={d}>
                {t("statisticsLibrary.learnerFilters.days", { count: d })}
              </option>
            ))}
          </select>
        </label>
      )}

      {kind === "sessions" && (
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs text-typography-600">
            {t("statisticsLibrary.learnerFilters.atLeast")}
            <input
              type="number"
              min={0}
              value={min}
              onChange={e => setMin(e.target.value)}
              className={`${field} w-28`}
              data-testid="statistics-learner-filter-min"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-typography-600">
            {t("statisticsLibrary.learnerFilters.atMost")}
            <input
              type="number"
              min={0}
              value={max}
              onChange={e => setMax(e.target.value)}
              className={`${field} w-28`}
              data-testid="statistics-learner-filter-max"
            />
          </label>
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!ready}
          onClick={add}
          className="min-h-11 rounded border border-[#264d8e] bg-[#264d8e] px-4 text-sm font-medium text-white disabled:opacity-50"
          data-testid="statistics-learner-filter-apply"
        >
          {t("statisticsLibrary.learnerFilters.apply")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium"
        >
          {t("statisticsLibrary.learnerFilters.cancel")}
        </button>
      </div>
    </div>
  );
};

/**
 * TSQ-009 Learner table: every learner, narrowed the way a spreadsheet filter
 * narrows rows. Status chips, then any conditions stacked with "Add filter"
 * (on a course and where they are on it, inactive for a while, how many
 * sessions), all applied together on the server so the count and every page are
 * of the narrowed list. Sort by a column; download or copy the emails of
 * everyone who matches, not just this page.
 */
export const LearnerTable: FunctionComponent<{
  entry: StatisticsChartEntry;
  range: OrganizationMetricsRange;
}> = ({ entry, range }) => {
  const { t } = useTranslation();
  const show = useShowFor("TSQ-009");
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState<LearnerUsageStatus[]>(statusesFrom(show));
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useState<{ field: LearnerUsageSortField; order: "ASC" | "DESC" }>({
    field: "lastActivityAt",
    order: "ASC",
  });
  const [busy, setBusy] = useState<"csv" | "copy" | null>(null);
  const [copied, setCopied] = useState(false);
  const { data: courses } = useGetStatisticsScopeOptionsQuery(
    { kind: "course" },
    { skip: !conditions.some(c => c.kind === "course") },
  );
  const [fetchPage] = useLazyGetStatisticsChartQuery();

  // A later link to this card (other statuses) narrows it again.
  useEffect(() => {
    if (show) {
      setStatuses(statusesFrom(show));
      setOffset(0);
    }
  }, [show]);

  const request: GetStatisticsChartRequest = {
    id: entry.id,
    range,
    search: search || undefined,
    status: statuses.length ? statuses.join(",") : undefined,
    sortBy: sort.field,
    order: sort.order,
    ...conditionParams(conditions),
  };
  const { data, isFetching, isError, refetch } = useGetStatisticsChartQuery({
    ...request,
    limit: PAGE_SIZE,
    offset,
  });
  const table = data?.data as LearnerTableData | undefined;

  const narrowed = (fn: () => void) => {
    setOffset(0);
    fn();
  };
  const toggleStatus = (s: LearnerUsageStatus) =>
    narrowed(() =>
      setStatuses(prev => (prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])),
    );
  const addCondition = (c: Condition) =>
    narrowed(() => {
      setConditions(prev => [...prev.filter(x => x.kind !== c.kind), c]);
      setAdding(false);
    });
  const removeCondition = (kind: Condition["kind"]) =>
    narrowed(() => setConditions(prev => prev.filter(x => x.kind !== kind)));
  const sortBy = (field: LearnerUsageSortField, firstOrder: "ASC" | "DESC") =>
    narrowed(() =>
      setSort(prev =>
        prev.field === field
          ? { field, order: prev.order === "ASC" ? "DESC" : "ASC" }
          : { field, order: firstOrder },
      ),
    );

  /** Everyone who matches, page after page. */
  const readAll = async (): Promise<LearnerUsageRow[]> => {
    const rows: LearnerUsageRow[] = [];
    for (let from = 0; ; from += DOWNLOAD_PAGE) {
      const res = await fetchPage({ ...request, limit: DOWNLOAD_PAGE, offset: from }).unwrap();
      const page = res.data as LearnerTableData;
      rows.push(...page.data);
      if (page.data.length < DOWNLOAD_PAGE || rows.length >= page.count) return rows;
    }
  };

  const onDownload = async () => {
    setBusy("csv");
    try {
      const rows = await readAll();
      const header = [
        t("statisticsLibrary.table.learner"),
        t("statisticsLibrary.courseLearners.columns.email"),
        t("statisticsLibrary.table.status"),
        t("statisticsLibrary.table.lastActive"),
        t("statisticsLibrary.table.sessions"),
        t("statisticsLibrary.table.coursesCompleted"),
      ];
      const lines = rows.map(r =>
        [
          r.name,
          r.email,
          t(STATUS_STYLE[r.status].labelKey),
          r.lastActivityAt ? r.lastActivityAt.slice(0, 10) : "",
          r.roleplaySessionsCompleted,
          r.coursesCompleted,
        ]
          .map(csvCell)
          .join(","),
      );
      const csv = [header.map(csvCell).join(","), ...lines].join("\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "learners.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(null);
    }
  };

  const onCopy = async () => {
    setBusy("copy");
    try {
      const rows = await readAll();
      const emails = [...new Set(rows.map(r => r.email).filter(Boolean))];
      await navigator.clipboard.writeText(emails.join(", "));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    } finally {
      setBusy(null);
    }
  };

  const conditionLabel = (c: Condition): string => {
    if (c.kind === "course") {
      const title = courses?.find(o => o.id === c.courseId)?.label ?? "…";
      const where = c.states.length
        ? c.states.map(s => t(`statisticsLibrary.learnerFilters.state.${s}`)).join(" / ")
        : t("statisticsLibrary.learnerFilters.anyState");
      return t("statisticsLibrary.learnerFilters.onCourse", { title, where });
    }
    if (c.kind === "inactive")
      return t("statisticsLibrary.learnerFilters.inactiveChip", { count: c.days });
    if (c.min !== undefined && c.max !== undefined)
      return t("statisticsLibrary.learnerFilters.sessionsBetween", { min: c.min, max: c.max });
    if (c.min !== undefined)
      return t("statisticsLibrary.learnerFilters.sessionsAtLeast", { count: c.min });
    return t("statisticsLibrary.learnerFilters.sessionsAtMost", { count: c.max ?? 0 });
  };

  const narrowedAtAll = statuses.length > 0 || conditions.length > 0 || !!search;
  const total = table?.count ?? 0;

  return (
    <div data-testid="statistics-card-TSQ-009">
      <StatCard
        title={entry.question}
        basis={entry.basis}
        takeaway={
          table
            ? narrowedAtAll
              ? t("statisticsLibrary.takeaway.learnerTableNarrowed", { count: total })
              : t("statisticsLibrary.takeaway.learnerTable", { count: total })
            : null
        }
        loading={isFetching && !table}
        error={isError}
        onRetry={refetch}
      >
        <div className="flex flex-col gap-3" data-testid="statistics-learner-table">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label={t("statisticsLibrary.learnerFilters.status")}
          >
            {LEARNER_USAGE_STATUSES.map(s => (
              <button
                key={s}
                type="button"
                aria-pressed={statuses.includes(s)}
                onClick={() => toggleStatus(s)}
                className={`flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm ${
                  statuses.includes(s)
                    ? "border-primary-500 bg-primary-50 font-medium text-primary-700"
                    : "border-border-light bg-white text-typography-700"
                }`}
                data-testid={`statistics-learner-status-${s}`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: STATUS_STYLE[s].bar }}
                  aria-hidden="true"
                />
                {t(STATUS_STYLE[s].labelKey)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {conditions.map(c => (
              <Chip
                key={c.kind}
                onRemove={() => removeCondition(c.kind)}
                removeLabel={t("statisticsLibrary.learnerFilters.remove", {
                  filter: conditionLabel(c),
                })}
              >
                {conditionLabel(c)}
              </Chip>
            ))}
            {!adding && (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="min-h-11 rounded-full border border-dashed border-border-dark bg-white px-3 text-sm text-typography-700"
                data-testid="statistics-learner-add-filter"
              >
                + {t("statisticsLibrary.learnerFilters.add")}
              </button>
            )}
            {narrowedAtAll && (
              <button
                type="button"
                onClick={() =>
                  narrowed(() => {
                    setStatuses([]);
                    setConditions([]);
                    setSearch("");
                  })
                }
                className="min-h-11 px-2 text-sm text-[#2a5db0] underline"
                data-testid="statistics-learner-clear-filters"
              >
                {t("statisticsLibrary.learnerFilters.clear")}
              </button>
            )}
          </div>
          {adding && <AddCondition onAdd={addCondition} onCancel={() => setAdding(false)} />}

          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="flex max-w-xs flex-1 flex-col gap-1 text-xs text-typography-600">
              {t("statisticsLibrary.table.search")}
              <input
                type="search"
                value={search}
                onChange={e => narrowed(() => setSearch(e.target.value))}
                placeholder={t("statisticsLibrary.table.searchPlaceholder")}
                className="min-h-11 rounded border border-[#cfc9bb] px-3 text-sm text-typography-900"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onCopy}
                disabled={total === 0 || busy !== null}
                className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium text-typography-900 disabled:opacity-50"
                data-testid="statistics-learner-copy"
              >
                {copied
                  ? t("statisticsLibrary.courseLearners.copied")
                  : t("statisticsLibrary.courseLearners.copyEmails", { count: total })}
              </button>
              <button
                type="button"
                onClick={onDownload}
                disabled={total === 0 || busy !== null}
                className="min-h-11 rounded border border-border-light bg-white px-4 text-sm font-medium text-typography-900 disabled:opacity-50"
                data-testid="statistics-learner-download"
              >
                {busy === "csv"
                  ? t("statisticsLibrary.learnerFilters.preparing")
                  : t("statisticsLibrary.courseLearners.download")}
              </button>
            </div>
          </div>

          {table && table.data.length === 0 ? (
            <p className="text-sm text-typography-600" data-testid="statistics-learner-none">
              {narrowedAtAll
                ? t("statisticsLibrary.learnerFilters.noneMatch")
                : t("statisticsLibrary.status.none")}
            </p>
          ) : (
            table && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-sm">
                  <thead>
                    <tr className="text-left text-xs text-typography-600">
                      {SORTABLE.map(col => {
                        const active = sort.field === col.field;
                        return (
                          <th
                            key={col.field}
                            className="p-2 font-medium first:pl-0"
                            aria-sort={
                              active ? (sort.order === "ASC" ? "ascending" : "descending") : "none"
                            }
                          >
                            <button
                              type="button"
                              onClick={() => sortBy(col.field, col.firstOrder)}
                              className={`min-h-11 text-left ${active ? "text-typography-900" : ""}`}
                              data-testid={`statistics-learner-sort-${col.field}`}
                            >
                              {t(col.labelKey)}
                              <span aria-hidden="true" className="ml-1">
                                {active ? (sort.order === "ASC" ? "↑" : "↓") : "↕"}
                              </span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {table.data.map(row => (
                      <tr key={row.id} className="border-t border-[#efebe0]">
                        <td className="py-3 pr-2">
                          <span className="block text-typography-900">{row.name || row.email}</span>
                          {row.name && (
                            <span className="block text-xs text-typography-500">{row.email}</span>
                          )}
                        </td>
                        <td className="p-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium"
                            style={{
                              background: STATUS_STYLE[row.status].chipBg,
                              color: STATUS_STYLE[row.status].chipFg,
                            }}
                          >
                            {t(STATUS_STYLE[row.status].labelKey)}
                          </span>
                        </td>
                        <td className="p-2 text-typography-700">
                          {fmtDays(row.daysSinceLastActivity, t)}
                        </td>
                        <td className="p-2 text-typography-700">{row.roleplaySessionsCompleted}</td>
                        <td className="p-2 text-typography-700">{row.coursesCompleted}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {table && total > 0 && (
            <div className="flex items-center justify-between gap-3 text-sm text-typography-600">
              <span>
                {t("statisticsLibrary.table.showing", {
                  from: offset + 1,
                  to: offset + table.data.length,
                  total,
                })}
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  className="min-h-11 rounded border border-[#cfc9bb] bg-white px-3 text-sm font-medium disabled:opacity-50"
                >
                  {t("statisticsLibrary.table.previous")}
                </button>
                <button
                  type="button"
                  disabled={offset + table.data.length >= total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                  className="min-h-11 rounded border border-[#cfc9bb] bg-white px-3 text-sm font-medium disabled:opacity-50"
                >
                  {t("statisticsLibrary.table.next")}
                </button>
              </span>
            </div>
          )}
        </div>
      </StatCard>
    </div>
  );
};
