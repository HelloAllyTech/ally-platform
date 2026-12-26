import React from "react";

import { Link, Navigate, useParams } from "react-router-dom";

import { Spinner } from "@ally-ui-mono/design-system";
import { useGetBugFindingQuery } from "@api/bugHunter";
import { useGetRoadmapOpportunityQuery } from "@api/productRoadmap";
import { ROUTES } from "@constants";
import { type BugFindingDetail, BugFindingSource, BugFindingStatus } from "@types";

import {
  BUG_FINDING_SEVERITY_LABELS,
  BUG_FINDING_SOURCE_LABELS,
  BUG_FINDING_STATUS_LABELS,
} from "../../BugHunter/bugFindingLabels";
import { duplicateKey } from "../../BugHunter/findingsView";
import { FindingWorkLog, workLogEntries } from "../../BugHunter/FindingWorkLog";
import { HubLoadFailed, isNotFound } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { BugDecisions } from "./BugDecisions";
import { firstName, fixPlan, splitReport, statusStep, sureLevel } from "./bugModel";
import { BugsList, severityChip, statusChip } from "./BugsList";
import { shortDateTime } from "../copy";
import { bugsCopy as c } from "./copy";
import { useBugsView, useHubBugs } from "./useHubBugs";
import { DESKTOP_QUERY, useMedia } from "../usePhone";

const NotOpen: React.FC<{ accessKnown: boolean }> = ({ accessKnown }) =>
  accessKnown ? (
    <p className="m-0 p-6 text-sm text-typography-700">{c.notOpen}</p>
  ) : (
    <div className="p-6">
      <Spinner label="Loading" />
    </div>
  );

/** Bug Hunter is working on it: its page reads it again every few seconds (audit 12-10 #11). */
const MOVING: string[] = [
  BugFindingStatus.APPROVED,
  BugFindingStatus.QUEUED,
  BugFindingStatus.COORDINATING,
  BugFindingStatus.FIXING,
  BugFindingStatus.MERGED,
  BugFindingStatus.RELEASING,
];
export const BUG_POLL_MS = 5000;

const Loading = () => (
  <div className="p-6">
    <Spinner label="Loading" />
  </div>
);

/**
 * /product-hub/bugs. On a phone the page is the list; beside the desktop panel, which already lists
 * the bugs, it opens the first one in it (12-24), or says there are none.
 */
export const BugsHome: React.FC = () => {
  const { allowed, accessKnown, loaded, rows, findings } = useBugsView();
  const desktop = useMedia(DESKTOP_QUERY);
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (desktop && rows.length) return <Navigate to={hubPath.bug(rows[0].finding.id)} replace />;
  return (
    <div className="flex h-full flex-col" data-testid="hub-bugs-home">
      <div className="flex min-h-0 flex-1 lg:hidden">
        <BugsList phone />
      </div>
      {/* A failed or slow load is said in the panel beside it. */}
      {loaded && (
        <p className="m-0 hidden p-6 text-sm text-typography-700 lg:block">
          {findings.length ? c.pick : c.empty}
        </p>
      )}
    </div>
  );
};

const when = shortDateTime;

const Section: React.FC<{ title: string; children: React.ReactNode; testId?: string }> = ({
  title,
  children,
  testId,
}) => (
  <section
    data-testid={testId}
    aria-label={title}
    className="mb-3.5 border border-solid border-border-light bg-white px-[18px] py-3.5"
  >
    <h2 className="m-0 mb-2 text-xs font-semibold uppercase tracking-[.3px] text-typography-700">
      {title}
    </h2>
    {children}
  </section>
);

/** The board's six steps, the current one bold; a bug closed without a fix says so instead. */
const StatusSteps: React.FC<{ finding: BugFindingDetail }> = ({ finding }) => {
  const at = statusStep(finding);
  if (at === null) {
    return (
      <p className="m-0 text-sm" data-testid="hub-bug-closed">
        {c.closed(BUG_FINDING_STATUS_LABELS[finding.status])}
      </p>
    );
  }
  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-x-1 p-0 text-sm leading-[1.8]">
      {c.steps.map((step, i) => (
        <li key={step} className="flex items-center gap-1">
          <span
            aria-current={i === at ? "step" : undefined}
            className={
              i === at
                ? "font-semibold text-typography-900"
                : i < at
                  ? "text-typography-900"
                  : "text-neutral-400"
            }
          >
            {step}
          </span>
          {i < c.steps.length - 1 && (
            <span aria-hidden className="text-neutral-400">
              →
            </span>
          )}
        </li>
      ))}
    </ol>
  );
};

const DetailRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex gap-2 text-sm leading-[1.8]">
    <dt className="w-24 shrink-0 text-typography-700">{label}</dt>
    <dd className="m-0 min-w-0 break-words">{children}</dd>
  </div>
);

/** One bug's page (board HubBugs): a page, not a drawer. Read-only unless the viewer can decide. */
export const BugPage: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { allowed, accessKnown, canDecide, findings } = useHubBugs();
  const [moving, setMoving] = React.useState(false);
  const {
    data: finding,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetBugFindingQuery(id, {
    skip: !allowed || !id,
    pollingInterval: moving ? BUG_POLL_MS : 0,
    skipPollingIfUnfocused: true,
  });
  const status = finding?.status;
  React.useEffect(() => setMoving(!!status && MOVING.includes(status)), [status]);
  const reportId = finding?.source === BugFindingSource.REPORTED_BUG ? finding.reportedBugId : null;
  // The report behind a reported bug: its code, who filed it and when (the old Roadmap's own API).
  const { data: report } = useGetRoadmapOpportunityQuery(reportId ?? "", { skip: !reportId });

  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (isLoading) return <Loading />;
  if (isError && !finding && !isNotFound(error)) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <HubLoadFailed label={c.loadFailed} onRetry={refetch} className="text-sm" />
        <Link to={hubPath.bugs()} className="text-sm text-primary-500">
          {c.back}
        </Link>
      </div>
    );
  }
  if (isError || !finding) {
    return (
      <div className="flex flex-col gap-3 p-6 text-sm text-typography-700">
        <p className="m-0">{c.notFound}</p>
        <Link to={hubPath.bugs()} className="text-primary-500">
          {c.back}
        </Link>
      </div>
    );
  }

  const reported = finding.source === BugFindingSource.REPORTED_BUG;
  const text = splitReport(finding.description);
  const reporterName = report?.creator?.name ?? finding.report?.reportedByName ?? null;
  const screen =
    text.screen ??
    (typeof finding.report?.reporterContext?.screen === "string"
      ? (finding.report.reporterContext.screen as string)
      : null);
  const sameKey = duplicateKey(finding);
  const duplicates = findings.filter(
    f => f.id !== finding.id && duplicateKey(f) === sameKey,
  ).length;
  const sure = sureLevel(finding.confidence);
  const plan = fixPlan(finding);
  const log = workLogEntries(finding);
  const pr = finding.pr ?? (finding.prUrl ? { number: null, url: finding.prUrl } : null);

  const byLine = [
    reported ? c.reportedBy(reporterName ?? c.someone) : c.foundBy,
    when(report?.createdAt ? String(report.createdAt) : finding.createdAt),
    screen,
  ]
    .filter(Boolean)
    .join(" · ");
  const topLine = [report?.code ?? null, c.kind, finding.repo].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-full flex-col" data-testid="hub-bug-page">
      <header className="flex flex-wrap items-start gap-4 border-0 border-b border-solid border-border-light bg-white px-6 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm text-typography-700" data-testid="hub-bug-kind">
            {topLine}
          </div>
          {/* The title wraps: never cut off. */}
          <h1 className="m-0 mt-1 break-words text-2xl font-semibold leading-[1.3] text-typography-900">
            {finding.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {severityChip(finding.severity)}
            {statusChip(finding)}
            <span className="text-sm text-typography-700" data-testid="hub-bug-by">
              {byLine}
            </span>
          </div>
        </div>
        {canDecide && <BugDecisions finding={finding} />}
      </header>
      <div className="flex flex-col gap-5 px-6 py-4 lg:flex-row">
        <div className="min-w-0 flex-1">
          <Section
            title={reported ? c.inWords(firstName(reporterName)) : c.whatFound}
            testId="hub-bug-words"
          >
            <p className="m-0 whitespace-pre-wrap break-words text-md leading-normal">
              {reported ? text.words : finding.description}
            </p>
          </Section>
          <Section title={c.evidence} testId="hub-bug-evidence">
            {finding.evidence ? (
              <p className="m-0 whitespace-pre-wrap break-words text-sm leading-normal">
                {finding.evidence}
              </p>
            ) : (
              <p className="m-0 text-sm text-typography-700">{c.noEvidence}</p>
            )}
          </Section>
          <Section title={c.plan} testId="hub-bug-plan">
            <p className="m-0 whitespace-pre-wrap break-words text-sm leading-normal">
              {plan ?? c.noPlan}
            </p>
            {sure && (
              <p className="m-0 mt-2 text-sm text-typography-700">
                {c.howSure(c.sure[sure], finding.repo)}
              </p>
            )}
          </Section>
          <Section title={c.workLog} testId="hub-bug-worklog">
            {log.length ? (
              <FindingWorkLog entries={log} />
            ) : (
              <p className="m-0 text-sm text-typography-700">{c.noWorkLog}</p>
            )}
          </Section>
        </div>
        <aside className="flex shrink-0 flex-col gap-3.5 lg:w-[300px]">
          <Section title={c.status} testId="hub-bug-status">
            <StatusSteps finding={finding} />
          </Section>
          <Section title={c.details} testId="hub-bug-details">
            <dl className="m-0">
              <DetailRow label={c.detail.severity}>
                {finding.severity ? BUG_FINDING_SEVERITY_LABELS[finding.severity] : c.notSet}
              </DetailRow>
              <DetailRow label={c.detail.repo}>{finding.repo ?? c.notSet}</DetailRow>
              <DetailRow label={c.detail.source}>
                {BUG_FINDING_SOURCE_LABELS[finding.source]}
              </DetailRow>
              <DetailRow label={c.detail.screen}>{screen ?? c.notSet}</DetailRow>
              <DetailRow label={c.detail.duplicates}>
                {duplicates ? String(duplicates) : c.none}
              </DetailRow>
            </dl>
          </Section>
          <Section title={c.pullRequest} testId="hub-bug-pr">
            {pr ? (
              <a
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-primary-500"
              >
                {c.openPr(pr.number ?? null)}
              </a>
            ) : (
              <p className="m-0 text-sm text-typography-700">{c.noPr}</p>
            )}
          </Section>
          <Link
            to={`${ROUTES.BUG_HUNTER_V2}?bug=${encodeURIComponent(finding.id)}`}
            className="text-sm text-primary-500 no-underline hover:underline"
          >
            {c.onBugHunter}
          </Link>
        </aside>
      </div>
    </div>
  );
};

/**
 * /product-hub/bugs/report/:reportId, the way in from a report (Home's "Open the bug"): the bug
 * Bug Hunter made from it, once it has; until then, that the report is saved.
 */
export const BugReportPage: React.FC = () => {
  const { reportId = "" } = useParams<{ reportId: string }>();
  const { allowed, accessKnown, findings, loaded } = useHubBugs({
    pollingInterval: BUG_POLL_MS,
  });
  const { data: report } = useGetRoadmapOpportunityQuery(reportId, {
    skip: !allowed || !reportId,
  });
  if (!allowed) return <NotOpen accessKnown={accessKnown} />;
  if (!loaded) return <Loading />;
  const bug = findings.find(f => f.reportedBugId === reportId);
  if (bug) return <Navigate to={hubPath.bug(bug.id)} replace />;
  return (
    <div
      className="flex flex-col gap-3 p-6 text-sm text-typography-700"
      data-testid="hub-bug-pending"
    >
      <p className="m-0">{c.waitingForBugHunter(report?.code ?? null)}</p>
      <Link to={hubPath.bugs()} className="text-primary-500">
        {c.back}
      </Link>
    </div>
  );
};
