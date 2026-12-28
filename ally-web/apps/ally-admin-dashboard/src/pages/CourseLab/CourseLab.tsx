import React, { useState } from "react";

import { Link } from "react-router-dom";

import {
  Button,
  EmptyState,
  InlineMessage,
  PageHeader,
  Skeleton,
  Table,
  Tag,
  type Column,
  type TagTone,
} from "@ally-ui-mono/design-system";
import { useGetCourseLabCoursesQuery, type CourseLabCheck, type CourseLabCourse } from "@api";
import { en, ROUTES } from "@constants";

const t = en.courseLab;

// Not "neutral" for statuses a Lab course is usually in: a clickable table row turns
// ds-sunken on hover, the neutral tag's own background, so the tag would vanish.
const STATUS_TONE: Record<string, TagTone> = {
  DRAFT: "accent",
  IN_REVIEW: "warning",
  ACTIVE: "success",
  ARCHIVED: "neutral",
};

/** Blocking checks that failed: what stands between the course and review. */
const failing = (course: CourseLabCourse) =>
  course.report.checks.filter(c => c.blocking && c.status === "fail").length;

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const CheckLine: React.FC<{ check: CourseLabCheck }> = ({ check }) => (
  <li className="py-2 border-b border-neutral-100 last:border-b-0">
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0">
        {check.status === "pass" && <Tag tone="success">{t.pass}</Tag>}
        {check.status === "fail" && (
          <Tag tone={check.blocking ? "danger" : "warning"}>{t.fail}</Tag>
        )}
        {check.status === "not_run" && <Tag>—</Tag>}
      </span>
      <span className="text-sm text-typography-900">
        {check.id}. {check.name}
        {!check.blocking && <span className="text-typography-500"> ({t.reportOnly})</span>}
      </span>
    </div>
    {check.problems.length > 0 && (
      <ul className="ml-[4.25rem] mt-1 list-disc pl-4 text-sm text-typography-700">
        {check.problems.map(problem => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    )}
    {check.status === "not_run" && check.note && (
      <p className="ml-[4.25rem] mt-1 text-xs text-typography-500">
        {t.notRunYet}: {check.note}
      </p>
    )}
  </li>
);

const Report: React.FC<{ course: CourseLabCourse }> = ({ course }) => (
  <section
    aria-label={`${t.detailsTitle}: ${course.title}`}
    className="mt-6 rounded-lg border border-neutral-200 bg-white px-5 py-4"
    data-testid="course-lab-report"
  >
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="text-base font-semibold text-typography-900">
        {t.detailsTitle}: {course.title}
      </h2>
      <Link
        to={ROUTES.EDIT_TRACK(course.id)}
        className="text-sm text-primary-600 hover:underline"
        data-testid="course-lab-open"
      >
        {t.open}
      </Link>
    </div>
    <ul className="mt-2">
      {course.report.checks.map(check => (
        <CheckLine key={check.id} check={check} />
      ))}
    </ul>
  </section>
);

/**
 * Course Lab: every course an agent wrote as a file and loaded as a draft, with
 * its check report run again on the course as it is now (GET /v1/learn/admin/course-lab).
 */
export const CourseLab: React.FC = () => {
  const { data, isLoading, isError, refetch, isFetching } = useGetCourseLabCoursesQuery();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const courses = data ?? [];
  const selected = courses.find(c => c.id === selectedId) ?? courses[0] ?? null;

  const columns: Column<CourseLabCourse>[] = [
    {
      key: "course",
      header: t.columns.course,
      render: course => (
        <span className={course.id === selected?.id ? "font-semibold" : undefined}>
          {course.title}
        </span>
      ),
    },
    {
      key: "status",
      header: t.columns.status,
      render: course => (
        <Tag tone={STATUS_TONE[course.status] ?? "neutral"}>
          {t.status[course.status] ?? course.status}
        </Tag>
      ),
    },
    {
      key: "checks",
      header: t.columns.checks,
      render: course => {
        const run = course.report.checks.filter(c => c.status !== "not_run");
        const passed = run.filter(c => c.status === "pass").length;
        const toFix = failing(course);
        return (
          <span className="flex flex-col">
            <Tag tone={toFix === 0 ? "success" : "danger"}>
              {toFix === 0 ? t.ready : t.notReady(toFix)}
            </Tag>
            <span className="mt-1 text-xs text-typography-500">{t.passed(passed, run.length)}</span>
          </span>
        );
      },
    },
    {
      key: "length",
      header: t.columns.length,
      render: course => t.minutes(course.report.estimatedMinutes),
    },
    { key: "loaded", header: t.columns.loaded, render: course => dateText(course.loadedAt) },
  ];

  return (
    <div className="py-[2px] font-primary" data-testid="course-lab-page">
      <PageHeader title={t.title} description={t.subtitle} />
      {isLoading ? (
        <div className="mt-6">
          <Skeleton lines={6} />
        </div>
      ) : isError ? (
        <div className="mt-6 flex flex-col items-start gap-3">
          <InlineMessage tone="danger">{t.loadError}</InlineMessage>
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            {t.retry}
          </Button>
        </div>
      ) : courses.length === 0 ? (
        <div className="mt-6">
          <EmptyState title={t.emptyTitle} description={t.emptyBody} />
        </div>
      ) : (
        <>
          <div className="mt-6">
            <Table
              caption={t.caption}
              columns={columns}
              rows={courses}
              rowKey={course => course.id}
              onRowClick={course => setSelectedId(course.id)}
            />
          </div>
          {selected && <Report course={selected} />}
        </>
      )}
    </div>
  );
};
