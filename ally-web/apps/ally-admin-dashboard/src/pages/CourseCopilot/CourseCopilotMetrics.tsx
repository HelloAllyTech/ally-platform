import React, { useState } from "react";

import { Link } from "react-router-dom";

import { useGetCourseCopilotMetricsQuery } from "@api";
import { InlineNotification, SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en, ROUTES } from "@constants";
import { CourseCopilotLearnerCohort } from "@types";

const WINDOWS = [7, 30, 90] as const;

const pctText = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

const usd = (value: number | null): string => (value === null ? "—" : `$${value.toFixed(2)}`);

const duration = (minutes: number | null): string => {
  if (minutes === null) return "—";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = minutes / 60;
  if (hours < 48) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} days`;
};

const plain = (value: number | null): string => (value === null ? "—" : String(value));

const Tile: React.FC<{ label: string; value: string; note?: string }> = ({
  label,
  value,
  note,
}) => (
  <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
    <dt className="text-xs text-typography-600">{label}</dt>
    <dd className="mt-1 text-lg font-semibold text-typography-900">{value}</dd>
    {note && <dd className="text-xs text-typography-600">{note}</dd>}
  </div>
);

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="mt-8">
    <h2 className="text-base font-semibold text-typography-900">{title}</h2>
    {hint && <p className="mt-1 text-sm text-typography-600">{hint}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

const Row: React.FC<{ label: string; value: string; note?: string }> = ({ label, value, note }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-neutral-100 py-2 text-sm">
    <dt className="text-typography-700">{label}</dt>
    <dd className="text-right font-medium text-typography-900">
      {value}
      {note && <span className="ml-2 font-normal text-typography-600">{note}</span>}
    </dd>
  </div>
);

/**
 * Platform admins: Course Copilot's success metrics over the last 7/30/90 days, computed by
 * ally-be from its own tables (GET /v1/course-copilot/metrics). Test organisations are left out
 * unless the admin asks for them.
 */
export const CourseCopilotMetrics: React.FC = () => {
  const strings = en.courseCopilotMetrics;
  const [days, setDays] = useState<number>(30);
  const [includeTestOrgs, setIncludeTestOrgs] = useState(false);
  const { data, isLoading, isFetching, isError } = useGetCourseCopilotMetricsQuery({
    days,
    includeTestOrgs,
  });

  const cohortRows = (label: string, c: CourseCopilotLearnerCohort) => (
    <tr className="border-b border-neutral-100">
      <th scope="row" className="py-2 pr-4 text-left font-normal text-typography-700">
        {label}
      </th>
      <td className="py-2 pr-4 text-right">{c.courses}</td>
      <td className="py-2 pr-4 text-right">{c.started}</td>
      <td className="py-2 pr-4 text-right">{c.completed}</td>
      <td className="py-2 pr-4 text-right font-medium">
        {c.completionPct === null ? "—" : `${c.completionPct}%`}
      </td>
      <td className="py-2 text-right">{plain(c.medianDaysToComplete)}</td>
    </tr>
  );

  return (
    <div className="mx-auto w-full max-w-4xl p-4 md:p-6" data-testid="course-copilot-metrics">
      <Link to={ROUTES.COURSE_COPILOT} className="text-sm text-primary-600 hover:underline">
        ← {strings.back}
      </Link>
      <h1 className="mt-2 text-xl text-typography-900 md:text-2xl">{strings.title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-typography-600">{strings.subtitle}</p>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="inline-flex overflow-hidden rounded-md border border-neutral-300">
          {WINDOWS.map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`px-3 py-1.5 text-sm ${
                days === option
                  ? "bg-primary-600 text-white"
                  : "bg-white text-typography-700 hover:bg-neutral-100"
              }`}
            >
              {strings.window(option)}
            </button>
          ))}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-typography-700">
          <input
            type="checkbox"
            checked={includeTestOrgs}
            onChange={event => setIncludeTestOrgs(event.target.checked)}
          />
          {strings.includeTest}
        </label>
      </div>

      {isLoading ? (
        <div className="mt-6">
          <SkeletonText paragraph lineCount={6} />
        </div>
      ) : isError || !data ? (
        <div className="mt-6">
          <InlineNotification kind="error" lowContrast hideCloseButton title={strings.loadFailed} />
        </div>
      ) : (
        <div className={isFetching ? "opacity-60" : undefined}>
          {data.funnel.started === 0 && (
            <p className="mt-6 text-sm text-typography-600">{strings.empty}</p>
          )}

          <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="metrics-headline">
            <Tile label={strings.headline.started} value={String(data.funnel.started)} />
            <Tile
              label={strings.headline.published}
              value={String(data.funnel.published)}
              note={strings.headline.ofStarted(pctText(data.funnel.published, data.funnel.started))}
            />
            <Tile
              label={strings.headline.within7}
              value={String(data.publishedWithin7Days)}
              note={strings.headline.ofStarted(
                pctText(data.publishedWithin7Days, data.funnel.started),
              )}
            />
            <Tile
              label={strings.headline.timeToPublish}
              value={duration(
                data.speed.medianHoursToPublish === null
                  ? null
                  : data.speed.medianHoursToPublish * 60,
              )}
              note={
                data.publishTimeKnown < data.funnel.published
                  ? strings.headline.timeKnown(data.publishTimeKnown, data.funnel.published)
                  : undefined
              }
            />
            <Tile
              label={strings.headline.costPerPublished}
              value={usd(data.effort.costPerPublishedCourseUsd)}
            />
          </dl>

          <Section title={strings.funnel.title} hint={strings.funnel.hint}>
            <ol className="space-y-2" data-testid="metrics-funnel">
              {(
                [
                  ["started", data.funnel.started],
                  ["briefComplete", data.funnel.briefComplete],
                  ["approved", data.funnel.approved],
                  ["built", data.funnel.built],
                  ["published", data.funnel.published],
                  ["withLearners", data.funnel.withLearners],
                ] as const
              ).map(([key, count]) => {
                const share = data.funnel.started ? count / data.funnel.started : 0;
                return (
                  <li
                    key={key}
                    className="grid grid-cols-[12rem_1fr_6rem] items-center gap-3 text-sm"
                  >
                    <span className="text-typography-700">{strings.funnel[key]}</span>
                    <span className="h-3 rounded bg-neutral-100">
                      <span
                        className="block h-3 rounded bg-primary-500"
                        style={{ width: `${Math.round(share * 100)}%` }}
                      />
                    </span>
                    <span className="text-right font-medium text-typography-900">
                      {count}{" "}
                      <span className="font-normal text-typography-600">
                        ({pctText(count, data.funnel.started)})
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </Section>

          <div className="grid gap-x-10 md:grid-cols-2">
            <Section title={strings.speed.title}>
              <dl>
                <Row
                  label={strings.speed.toBrief}
                  value={duration(data.speed.medianMinutesToBrief)}
                />
                <Row
                  label={strings.speed.toApproval}
                  value={duration(data.speed.medianMinutesToApproval)}
                />
                <Row
                  label={strings.speed.toBuilt}
                  value={duration(data.speed.medianMinutesToBuilt)}
                />
                <Row
                  label={strings.speed.trainerMessages}
                  value={plain(data.effort.medianTrainerMessages)}
                />
                <Row
                  label={strings.speed.questions}
                  value={plain(data.effort.medianInterviewQuestions)}
                />
                <Row
                  label={strings.speed.costPerSession}
                  value={usd(data.effort.avgCostPerSessionUsd)}
                />
                <Row label={strings.speed.totalCost} value={usd(data.effort.totalCostUsd)} />
              </dl>
            </Section>

            <Section title={strings.quality.title} hint={strings.quality.hint}>
              <dl data-testid="metrics-quality">
                <Row
                  label={strings.quality.kept}
                  value={pctText(data.quality.keptItems, data.quality.generatedItems)}
                  note={strings.quality.of(data.quality.keptItems, data.quality.generatedItems)}
                />
                <Row
                  label={strings.quality.edited}
                  value={pctText(data.quality.editedItems, data.quality.generatedItems)}
                  note={strings.quality.of(data.quality.editedItems, data.quality.generatedItems)}
                />
                <Row
                  label={strings.quality.deleted}
                  value={pctText(data.quality.deletedItems, data.quality.generatedItems)}
                  note={strings.quality.of(data.quality.deletedItems, data.quality.generatedItems)}
                />
                <Row
                  label={strings.quality.failedJobs}
                  value={pctText(data.quality.failedJobs, data.quality.buildJobs)}
                  note={strings.quality.of(data.quality.failedJobs, data.quality.buildJobs)}
                />
                <Row
                  label={strings.quality.disputed}
                  value={pctText(data.quality.disputedQuizzes, data.quality.quizzes)}
                  note={strings.quality.of(data.quality.disputedQuizzes, data.quality.quizzes)}
                />
                <Row
                  label={strings.quality.warnings}
                  value={pctText(
                    data.quality.publishedWithWarnings,
                    data.quality.publishedSessions,
                  )}
                  note={strings.quality.of(
                    data.quality.publishedWithWarnings,
                    data.quality.publishedSessions,
                  )}
                />
              </dl>
            </Section>
          </div>

          <Section title={strings.learners.title} hint={strings.learners.hint}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="metrics-learners">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs text-typography-600">
                    <th className="py-2 pr-4 text-left font-normal">{strings.learners.cohort}</th>
                    <th className="py-2 pr-4 text-right font-normal">{strings.learners.courses}</th>
                    <th className="py-2 pr-4 text-right font-normal">{strings.learners.started}</th>
                    <th className="py-2 pr-4 text-right font-normal">
                      {strings.learners.completed}
                    </th>
                    <th className="py-2 pr-4 text-right font-normal">
                      {strings.learners.completion}
                    </th>
                    <th className="py-2 text-right font-normal">{strings.learners.medianDays}</th>
                  </tr>
                </thead>
                <tbody>
                  {cohortRows(strings.learners.copilot, data.learners.copilot)}
                  {cohortRows(strings.learners.handBuilt, data.learners.handBuilt)}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title={strings.adoption.title}>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile label={strings.adoption.created} value={String(data.adoption.coursesCreated)} />
              <Tile
                label={strings.adoption.viaCopilot}
                value={String(data.adoption.coursesViaCopilot)}
                note={pctText(data.adoption.coursesViaCopilot, data.adoption.coursesCreated)}
              />
              <Tile label={strings.adoption.trainers} value={String(data.adoption.trainers)} />
              <Tile label={strings.adoption.repeat} value={String(data.adoption.repeatTrainers)} />
            </dl>
          </Section>
        </div>
      )}
    </div>
  );
};
