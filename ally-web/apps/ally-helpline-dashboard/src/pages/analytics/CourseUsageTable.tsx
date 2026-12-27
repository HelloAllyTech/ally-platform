import { FunctionComponent, useEffect, useMemo, useState } from "react";

import { useTranslation } from "react-i18next";

import {
  Button as DsButton,
  InlineMessage,
  Spinner,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { GenericTable } from "@ally-ui-mono/ui-shared";
import { Column, FilterType } from "@ally-ui-mono/ui-shared/lib/generic-table/types";
import { useGetCourseRemindersQuery, useGetCourseUsageTableQuery } from "@api";
import { Download, NoResults } from "@assets";
import { Button, Chip, ChipConfig, FallbackUI } from "@components";
import { Permissions } from "@constants";
import { useUser } from "@hooks";
import { CourseUsageRow, CourseUsageSortField, GetCourseUsageTableRequest } from "@types";
import { hasPermissions } from "@utils";

import { CourseAssessmentDrawer } from "./CourseAssessmentDrawer";
import { CourseRemindersDrawer, formatReminderDate } from "./CourseRemindersDrawer";

const PAGE_SIZE = 25;

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString("en-US", { dateStyle: "medium" }) : "—";

const getCourseStatusChipConfig = (
  status: CourseUsageRow["status"],
  t: (key: string) => string,
): ChipConfig => {
  switch (status) {
    case "ACTIVE":
      return {
        label: t("organizationMetrics.courseUsage.status.active"),
        dotClassName: "bg-ds-success", // Green
        outerDivClassName: "bg-ds-success-bg",
      };
    case "ARCHIVED":
    default:
      return {
        label: t("organizationMetrics.courseUsage.status.archived"),
        dotClassName: "bg-ds-muted", // Gray
        outerDivClassName: "bg-ds-sunken",
      };
  }
};

const csvCell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const downloadCsv = (filename: string, csv: string) => {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * Per-course (Track 2.0) usage table: one row per course so a tenant admin
 * can see which courses are being taken, where learners stall, and how long
 * they take — not just the per-learner view above it. Deliberately all-time
 * (no range prop) — a course's lifetime performance, matching the per-learner
 * table's treatment of its own course columns. Search/sort are server-driven;
 * "Load more" accumulates pages the same way LearnerUsageTable does.
 */
export const CourseUsageTable: FunctionComponent = () => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<CourseUsageRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState<CourseUsageSortField>("learnersStarted");
  const [order, setOrder] = useState<"ASC" | "DESC">("ASC");
  const { permissions } = useUser();
  // Same gate the backend enforces for changing them; viewers see them read-only.
  const canEditReminders = hasPermissions(permissions, Permissions.EDIT_LEARNER_PROGRESS);
  const { data: reminderSettings } = useGetCourseRemindersQuery();
  const reminderFor = (trackId: string) => reminderSettings?.find(r => r.trackId === trackId);
  const [reminderCourse, setReminderCourse] = useState<{ id: string; title: string } | null>(null);
  const [assessmentCourse, setAssessmentCourse] = useState<{ id: string; title: string } | null>(
    null,
  );

  const params: GetCourseUsageTableRequest = useMemo(
    () => ({ search, sortBy, order, limit: PAGE_SIZE, offset }),
    [search, sortBy, order, offset],
  );

  // refetchOnMountOrArgChange: same reasoning as LearnerUsageTable — a
  // remount racing an in-flight fetch can otherwise leave the cache entry
  // stuck `pending` forever.
  const { data, isFetching, isError, refetch } = useGetCourseUsageTableQuery(params, {
    refetchOnMountOrArgChange: true,
  });

  useEffect(() => {
    setOffset(0);
  }, [search, sortBy, order]);

  useEffect(() => {
    if (!data) return;
    setRows(prev => (offset === 0 ? data.data : [...prev, ...data.data]));
  }, [data, offset]);

  const hasMore = !!data && rows.length < data.count;

  const handleFilterChange = ({
    filter,
    sort,
  }: {
    filter: Array<{ key: string; value: string | string[] }>;
    sort: { key: string; value: "ASC" | "DESC" | null };
  }) => {
    if (sort.key && sort.value) {
      setSortBy(sort.key as CourseUsageSortField);
      setOrder(sort.value);
    } else {
      setSortBy("learnersStarted");
      setOrder("ASC");
    }
    const titleFilter = filter.find(f => f.key === "title");
    const searchValue = typeof titleFilter?.value === "string" ? titleFilter.value.trim() : "";
    setSearch(searchValue || undefined);
  };

  const handleLoadMore = () => setOffset(prev => prev + PAGE_SIZE);

  const onExport = () => {
    const header = [
      t("organizationMetrics.courseUsage.columns.title"),
      t("organizationMetrics.courseUsage.columns.status"),
      t("organizationMetrics.courseUsage.columns.totalItems"),
      t("organizationMetrics.courseUsage.columns.assigned"),
      t("organizationMetrics.courseUsage.columns.started"),
      "Started rate %",
      t("organizationMetrics.courseUsage.columns.atLeast50"),
      "50%+ completion rate %",
      t("organizationMetrics.courseUsage.columns.completed100"),
      "100% completion rate %",
      t("organizationMetrics.courseUsage.columns.avgCompletionDays"),
      t("organizationMetrics.courseUsage.columns.medianCompletionDays"),
      t("organizationMetrics.courseUsage.columns.avgScore"),
      t("organizationMetrics.courseUsage.columns.inProgressActive"),
      t("organizationMetrics.courseUsage.columns.inProgressStalled"),
      t("organizationMetrics.courseUsage.columns.lastEnrollmentAt"),
    ];
    const csvRows = rows.map(r => [
      csvCell(r.title),
      csvCell(r.status),
      csvCell(r.totalItems),
      csvCell(r.learnersAssigned),
      csvCell(r.learnersStarted),
      csvCell(r.startedRatePct),
      csvCell(r.learnersAtLeast50),
      csvCell(r.completion50PlusRatePct),
      csvCell(r.learnersCompleted100),
      csvCell(r.completion100RatePct),
      csvCell(r.avgCompletionDays),
      csvCell(r.medianCompletionDays),
      csvCell(r.avgScore),
      csvCell(r.inProgressActive),
      csvCell(r.inProgressStalled),
      csvCell(formatDate(r.lastEnrollmentAt)),
    ]);
    const csv = [
      `# ${t("organizationMetrics.courseUsage.title")}`,
      header.map(csvCell).join(","),
      ...csvRows.map(row => row.join(",")),
    ].join("\n");
    downloadCsv("course-usage.csv", csv);
  };

  // Column<any>[], matching LearnerUsageTable's convention — GenericTable's
  // forwardRef generic doesn't infer cleanly from a concrete row type here.
  const columns: Column<any>[] = [
    {
      key: "title",
      header: t("organizationMetrics.courseUsage.columns.title"),
      sortable: true,
      filterable: true,
      filterType: FilterType.TEXT,
    },
    {
      key: "status",
      header: t("organizationMetrics.courseUsage.columns.status"),
      sortable: true,
      render: (_value, row) => <Chip config={getCourseStatusChipConfig(row.status, t)} />,
    },
    {
      key: "totalItems",
      header: t("organizationMetrics.courseUsage.columns.totalItems"),
      sortable: true,
    },
    {
      key: "learnersAssigned",
      header: t("organizationMetrics.courseUsage.columns.assigned"),
    },
    {
      key: "learnersStarted",
      header: t("organizationMetrics.courseUsage.columns.started"),
      sortable: true,
      render: (value: number, row) =>
        row.startedRatePct != null ? `${value} (${row.startedRatePct}%)` : value,
    },
    {
      key: "learnersAtLeast50",
      header: t("organizationMetrics.courseUsage.columns.atLeast50"),
      sortable: true,
      render: (value: number, row) =>
        row.completion50PlusRatePct != null ? `${value} (${row.completion50PlusRatePct}%)` : value,
    },
    {
      key: "learnersCompleted100",
      header: t("organizationMetrics.courseUsage.columns.completed100"),
      sortable: true,
      render: (value: number, row) =>
        row.completion100RatePct != null ? `${value} (${row.completion100RatePct}%)` : value,
    },
    {
      key: "avgCompletionDays",
      header: t("organizationMetrics.courseUsage.columns.completionTime"),
      sortable: true,
      render: (value: number | null, row) => {
        if (value == null) return "—";
        const median = row.medianCompletionDays;
        return median != null ? `${value}d (med ${median}d)` : `${value}d`;
      },
    },
    {
      key: "avgScore",
      header: t("organizationMetrics.courseUsage.columns.avgScore"),
      sortable: true,
      render: (value: number | null) => value ?? "—",
    },
    {
      key: "inProgressActive",
      header: t("organizationMetrics.courseUsage.columns.inProgress"),
      render: (value: number, row) =>
        t("organizationMetrics.courseUsage.inProgressCell", {
          active: value,
          stalled: row.inProgressStalled,
        }),
    },
    {
      key: "lastEnrollmentAt",
      header: t("organizationMetrics.courseUsage.columns.lastEnrollmentAt"),
      sortable: true,
      render: (value: string | null) => formatDate(value),
    },
    {
      key: "reminders",
      header: t("organizationMetrics.courseReminders.column"),
      render: (_value: unknown, row: CourseUsageRow) => {
        const setting = reminderFor(row.id);
        const label = setting?.enabled
          ? setting.dueAt
            ? t("organizationMetrics.courseReminders.onWithDue", {
                date: formatReminderDate(setting.dueAt),
              })
            : t("organizationMetrics.courseReminders.on")
          : t("organizationMetrics.courseReminders.off");
        return (
          <Button
            variant="text"
            onClick={() => setReminderCourse({ id: row.id, title: row.title })}
            data-testid={`course-reminders-action-${row.id}`}
          >
            {label}
          </Button>
        );
      },
    },
    // The row doesn't say whether the course has pre/post assessments, so the
    // action is on every row and the drawer's empty state covers the rest.
    {
      key: "assessment",
      header: "",
      render: (_value: unknown, row: CourseUsageRow) => (
        <TooltipProvider>
          <Tooltip label={t("organizationMetrics.courseAssessment.actionTooltip")}>
            <Button
              variant="text"
              onClick={() => setAssessmentCourse({ id: row.id, title: row.title })}
              data-testid={`course-assessment-action-${row.id}`}
            >
              {t("organizationMetrics.courseAssessment.action")}
            </Button>
          </Tooltip>
        </TooltipProvider>
      ),
    },
  ];

  if (isError) {
    return (
      <InlineMessage tone="danger" title={t("organizationMetrics.courseUsage.errorTitle")}>
        <div className="flex flex-col items-start gap-2">
          <span>{t("organizationMetrics.courseUsage.errorSubtitle")}</span>
          <DsButton variant="secondary" size="sm" onClick={() => refetch()}>
            {t("organizationMetrics.states.retry")}
          </DsButton>
        </div>
      </InlineMessage>
    );
  }

  if (isFetching && offset === 0 && rows.length === 0) {
    return (
      <div className="flex justify-center items-center py-12" data-testid="course-usage-loading">
        <Spinner label="Loading" size="lg" />
      </div>
    );
  }

  return (
    <div data-testid="course-usage-table-section">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-medium text-typography-900">
            {t("organizationMetrics.courseUsage.title")}
          </h3>
          <p className="text-sm text-typography-600">
            {t("organizationMetrics.courseUsage.caption")}
          </p>
        </div>
        <Button
          variant="text"
          onClick={onExport}
          disabled={rows.length === 0}
          className="flex items-center gap-2"
        >
          <Download className="w-4 h-4" />
          {t("organizationMetrics.courseUsage.exportCsv")}
        </Button>
      </div>

      {rows.length === 0 && !isFetching ? (
        <FallbackUI
          icon={<NoResults />}
          mainMessage={t("organizationMetrics.courseUsage.emptyTitle")}
          description={t("organizationMetrics.courseUsage.emptyDescription")}
          className="py-[60px]"
        />
      ) : (
        <GenericTable
          columns={columns}
          data={rows}
          isLoading={isFetching}
          showSelectedFilters
          onFilterChange={handleFilterChange}
          handleLoadMore={hasMore ? handleLoadMore : undefined}
          loadMoreLabel={t("common.loadMore", "Load more")}
          className="min-w-full font-secondary text-sm text-typography-800"
        />
      )}
      {reminderCourse && (
        <CourseRemindersDrawer
          open
          onClose={() => setReminderCourse(null)}
          trackId={reminderCourse.id}
          courseTitle={reminderCourse.title}
          setting={reminderFor(reminderCourse.id)}
          canEdit={canEditReminders}
        />
      )}
      {assessmentCourse && (
        <CourseAssessmentDrawer
          open
          onClose={() => setAssessmentCourse(null)}
          trackId={assessmentCourse.id}
          courseTitle={assessmentCourse.title}
        />
      )}
    </div>
  );
};

export default CourseUsageTable;
