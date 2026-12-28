import { FunctionComponent, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Combobox, Field } from "@ally-ui-mono/design-system";
import { useGetCustomerOrgCourseQuery, useGetCustomerOrgCoursesQuery } from "@api";
import type { CustomerCourseDetail, CustomerCourseRow, CustomerOrgRow } from "@types";

const dash = "—";

/** Minutes up to two hours, then hours: a module that took days reads "98.3 hours", not "5895 min". */
const moduleTime = (
  minutes: number,
  t: (key: string, options?: Record<string, unknown>) => string,
) =>
  minutes >= 120
    ? t("statisticsLibrary.modules.hours", { value: Math.round((minutes / 60) * 10) / 10 })
    : t("statisticsLibrary.modules.minutes", { value: Math.round(minutes) });
const num = (value: number | null, digits = 0): string =>
  value === null ? dash : value.toLocaleString(undefined, { maximumFractionDigits: digits });

interface OrgInDepthProps {
  /** The organisations the person may see, as the overview lists them. */
  orgs: CustomerOrgRow[];
}

/**
 * One organisation in depth, for Ally staff: an Organisation dropdown, and under
 * it a Course dropdown. With "All courses" it shows how each course in that
 * organisation is doing; with one course it shows that course module by module.
 * The numbers are the ones the organisation's own admins see on their Course
 * tab, so a conversation about them starts from the same figures.
 */
export const OrgInDepth: FunctionComponent<OrgInDepthProps> = ({ orgs }) => {
  const { t } = useTranslation();
  const [tenantId, setTenantId] = useState("");
  const [courseId, setCourseId] = useState("");
  const org = orgs.find(o => o.tenantId === tenantId);
  const sorted = [...orgs].sort((a, b) => a.name.localeCompare(b.name));

  const orgOptions = [
    { value: "", label: t("statisticsLibrary.customers.depth.orgChoose") },
    ...sorted.map(o => ({ value: o.tenantId, label: o.name })),
  ];

  const courses = useGetCustomerOrgCoursesQuery(tenantId, { skip: !tenantId });
  const course = useGetCustomerOrgCourseQuery(
    { tenantId, courseId },
    { skip: !tenantId || !courseId },
  );

  const courseOptions = [
    { value: "", label: t("statisticsLibrary.customers.depth.allCourses") },
    ...(courses.data?.courses ?? []).map(c => ({ value: c.id, label: c.title })),
  ];

  const chooseOrg = (id: string) => {
    setTenantId(id);
    // A course belongs to one organisation, so changing organisation clears it.
    setCourseId("");
  };

  return (
    <section
      className="flex flex-col gap-4 rounded-xl border border-badge-border bg-white p-5 md:px-6"
      aria-labelledby="customers-depth-title"
      data-testid="customers-depth"
    >
      <h2 id="customers-depth-title" className="text-base font-semibold text-typography-900">
        {t("statisticsLibrary.customers.depth.title")}
      </h2>

      <div className="flex flex-col gap-3">
        <div className="w-full max-w-sm" data-testid="customers-depth-org">
          <Field label={t("statisticsLibrary.customers.depth.orgLabel")}>
            <Combobox
              options={orgOptions}
              value={tenantId}
              onValueChange={chooseOrg}
              placeholder={t("statisticsLibrary.customers.depth.orgChoose")}
            />
          </Field>
        </div>
        <div className="w-full max-w-sm" data-testid="customers-depth-course">
          <Field label={t("statisticsLibrary.customers.depth.courseLabel")}>
            <Combobox
              options={courseOptions}
              value={courseId}
              onValueChange={setCourseId}
              disabled={!tenantId || !courses.data}
              placeholder={t("statisticsLibrary.customers.depth.allCourses")}
            />
          </Field>
        </div>
      </div>

      {!tenantId ? (
        <p className="text-sm text-typography-600" data-testid="customers-depth-prompt">
          {t("statisticsLibrary.customers.depth.prompt")}
        </p>
      ) : courses.isError ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-typography-700">
            {t("statisticsLibrary.customers.depth.error")}
          </p>
          <Button
            variant="secondary"
            onClick={() => courses.refetch()}
            data-testid="customers-depth-retry"
          >
            {t("statisticsLibrary.card.retry")}
          </Button>
        </div>
      ) : !courses.data ? (
        <p className="text-sm text-typography-600" role="status">
          {t("statisticsLibrary.card.loading")}
        </p>
      ) : courseId ? (
        <CourseModules
          detail={course.data}
          loading={course.isFetching && !course.data}
          error={course.isError}
          onRetry={() => course.refetch()}
          title={courses.data.courses.find(c => c.id === courseId)?.title ?? ""}
        />
      ) : (
        <CourseTable
          rows={courses.data.courses}
          hideScores={!!org?.belowFloor}
          onOpen={setCourseId}
        />
      )}

      {tenantId && (
        <p className="text-xs text-typography-500" data-testid="customers-depth-note">
          {t("statisticsLibrary.customers.depth.note")}
        </p>
      )}
    </section>
  );
};

const CourseTable: FunctionComponent<{
  rows: CustomerCourseRow[];
  hideScores: boolean;
  onOpen: (id: string) => void;
}> = ({ rows, hideScores, onOpen }) => {
  const { t } = useTranslation();
  if (rows.length === 0) {
    return (
      <p className="text-sm text-typography-600" data-testid="customers-depth-none">
        {t("statisticsLibrary.customers.depth.coursesNone")}
      </p>
    );
  }
  const started = rows.reduce((n, r) => n + r.started, 0);
  const completed = rows.reduce((n, r) => n + r.completed, 0);
  const stalled = rows.reduce((n, r) => n + r.stalled, 0);
  const heads = [
    "course",
    "started",
    "finished",
    "finishedPercent",
    "typicalDays",
    "stalled",
    "score",
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-typography-700" data-testid="customers-depth-summary">
        {t("statisticsLibrary.customers.depth.summary", {
          courses: rows.length,
          started,
          completed,
          stalled,
        })}
      </p>
      <div className="overflow-x-auto">
        <table
          className="w-full min-w-[640px] text-left text-sm"
          data-testid="customers-depth-table"
        >
          <thead>
            <tr className="border-b border-badge-border text-xs text-typography-600">
              {heads.map((h, i) => (
                <th key={h} className={`py-2 font-medium ${i === 0 ? "" : "text-right"}`}>
                  {t(`statisticsLibrary.customers.depth.columns.${h}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr
                key={r.id}
                className="border-b border-badge-border"
                data-testid={`customers-depth-row-${r.id}`}
              >
                <td className="py-2 pr-3">
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => onOpen(r.id)}
                    data-testid={`customers-depth-open-${r.id}`}
                  >
                    {r.title}
                  </Button>
                </td>
                <td className="py-2 text-right">{num(r.started)}</td>
                <td className="py-2 text-right">{num(r.completed)}</td>
                <td className="py-2 text-right">
                  {r.completedPercent === null ? dash : `${num(r.completedPercent)}%`}
                </td>
                <td className="py-2 text-right">{num(r.medianDays, 1)}</td>
                <td className="py-2 text-right">{num(r.stalled)}</td>
                <td className="py-2 text-right">{hideScores ? dash : num(r.averageScore)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const CourseModules: FunctionComponent<{
  detail?: CustomerCourseDetail;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  title: string;
}> = ({ detail, loading, error, onRetry, title }) => {
  const { t } = useTranslation();
  if (error) {
    return (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-sm text-typography-700">
          {t("statisticsLibrary.customers.depth.error")}
        </p>
        <Button variant="secondary" onClick={onRetry} data-testid="customers-depth-retry-course">
          {t("statisticsLibrary.card.retry")}
        </Button>
      </div>
    );
  }
  if (loading || !detail) {
    return (
      <p className="text-sm text-typography-600" role="status">
        {t("statisticsLibrary.card.loading")}
      </p>
    );
  }
  const facts: Array<[string, string]> = [
    ["items", num(detail.items)],
    ["enrolled", num(detail.enrolled)],
    ["started", num(detail.started)],
    ["finished", num(detail.completed)],
    [
      "finishedPercent",
      detail.completedPercent === null ? dash : `${num(detail.completedPercent)}%`,
    ],
    ["typicalDays", num(detail.medianDays, 1)],
  ];
  const most = Math.max(1, ...detail.modules.map(m => m.reached));
  return (
    <div className="flex flex-col gap-4" data-testid="customers-depth-course-view">
      <h3 className="text-base font-semibold text-typography-900">{title}</h3>
      <dl
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
        data-testid="customers-depth-facts"
      >
        {facts.map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs text-typography-600">
              {t(`statisticsLibrary.customers.depth.facts.${key}`)}
            </dt>
            <dd className="text-lg font-semibold text-typography-900">{value}</dd>
          </div>
        ))}
      </dl>
      <h4 className="text-sm font-semibold text-typography-900">
        {t("statisticsLibrary.customers.depth.modules")}
      </h4>
      {detail.modules.length === 0 ? (
        <p className="text-sm text-typography-600" data-testid="customers-depth-modules-none">
          {t("statisticsLibrary.customers.depth.modulesNone")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="customers-depth-modules">
          {detail.modules.map(m => (
            <li key={m.sectionId} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="text-typography-900">{m.title}</span>
                <span className="text-typography-600">
                  {t("statisticsLibrary.customers.depth.moduleLine", {
                    reached: m.reached,
                    finished: m.completed,
                  })}
                  {m.medianMinutes !== null &&
                    ` · ${t("statisticsLibrary.customers.depth.moduleLength", {
                      time: moduleTime(m.medianMinutes, t),
                    })}`}
                </span>
              </div>
              <div className="h-2 rounded bg-secondary-50" aria-hidden="true">
                <div
                  className="h-2 rounded bg-primary-500"
                  style={{ width: `${(m.reached / most) * 100}%` }}
                >
                  <div
                    className="h-2 rounded bg-status-sageDot"
                    style={{ width: `${m.reached > 0 ? (m.completed / m.reached) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
