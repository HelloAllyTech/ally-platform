import React, { useEffect, useState } from "react";

import {
  useCancelHandbookUpdateMutation,
  useGetHandbookVersionsQuery,
  useResumeHandbookUpdateMutation,
  type HandbookRun,
  type HandbookVersionRow,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { ConfirmDialog } from "./ConfirmDialog";
import { DropZone } from "./DropZone";
import {
  chaptersInIssues,
  failureHeadline,
  limitUsedUp,
  madeNoNewVersion,
  overviewView,
  shortDate,
  stepOf,
  summaryLine,
  usd,
  type OverviewView,
} from "./handbookRun";
import { needAttention } from "./handbookStatus";
import { HelpTip } from "./HelpTip";
import { LoadFailed } from "./LoadFailed";
import { StepStrip } from "./StepStrip";
import { IssuesPanel } from "./update/IssuesPanel";
import { RaiseLimitDialog } from "./update/RaiseLimitDialog";
import { RestoreDialog } from "./update/RestoreDialog";
import { RunProgress } from "./update/RunProgress";
import { UpdatePanel } from "./update/UpdatePanel";
import { VisibilitySwitch } from "./VisibilitySwitch";

import type { HandbookTabContext } from "./handbookTabs";

/**
 * Overview: where the handbook stands and the ONE next thing to do (plans/book-ai §10.2, §10.4).
 *
 * The state comes from the server (`Overview.state`, corrected by `overviewView`), so leaving the
 * page mid-update and coming back lands in the same place. Every state has at most one primary
 * button; everything else on the screen is secondary. The update flow (preview → confirm →
 * progress → done or stopped) runs inline here, and each way it can stop says what was kept and
 * what to do next.
 */
export const OverviewTab: React.FC<HandbookTabContext> = ({
  slug,
  overview,
  run,
  onChooseFiles,
  goToTab,
}) => {
  const copy = en.handbook.overview;
  const [updating, setUpdating] = useState(false);
  const [alreadyRunning, setAlreadyRunning] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [raising, setRaising] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopFailed, setStopFailed] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [askLive, setAskLive] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<{ id: string; number: number } | null>(null);
  const [cancel, cancelState] = useCancelHandbookUpdateMutation();
  const [resume, resumeState] = useResumeHandbookUpdateMutation();

  const data = overview.data;
  const view: OverviewView | null = data ? overviewView({ ...data, run }) : null;

  // A finished update names the version it made; the versions list says what's in it.
  const finished = run && (run.status === "done" || run.status === "cancelled") ? run : null;
  const versionsQuery = useGetHandbookVersionsQuery(slug, { skip: !finished && !data?.version });
  const versions = versionsQuery.data?.versions ?? [];

  // The panels belong to the state that opened them: once it moves on, they close.
  useEffect(() => {
    if (view !== "ready_first" && view !== "pending" && view !== "up_to_date") setUpdating(false);
    if (view !== "held") setReviewing(false);
    if (view !== "running") setAlreadyRunning(false);
    setActionFailed(false);
  }, [view]);

  if (overview.isLoading) {
    return <SkeletonText paragraph lineCount={4} data-testid="handbook-overview-loading" />;
  }
  if (overview.isError || !data || !view) return <LoadFailed onRetry={overview.refetch} />;

  const live = data.visibility === "live";
  const visibilityWord = live ? en.handbook.visibility.live : en.handbook.visibility.hidden;
  const attention = needAttention(data);
  const issues = data.issues?.length ? data.issues : (run?.issues ?? []);
  const versionNumber = data.version?.number ?? null;

  const continueRun = (target: HandbookRun) => {
    if (limitUsedUp(target)) {
      setRaising(true);
      return;
    }
    setActionFailed(false);
    resume({ slug, id: target.id })
      .unwrap()
      .catch(() => setActionFailed(true));
  };

  // ── Headline, body and the one primary action, by state ──────────────────────────────────────
  let headline: string;
  let body: string | null = null;
  let primary: { label: string; onClick: () => void; testId?: string } | null = null;

  switch (view) {
    case "empty":
      headline = copy.emptyHeadline;
      body = copy.emptyBody;
      break;
    case "reading":
      headline = copy.readingHeadline(data.documents - data.reading, data.documents);
      body = copy.readingBody;
      break;
    case "none_ready":
      headline = copy.noneReadableHeadline;
      body = copy.noneReadableBody;
      primary = { label: copy.seeDocuments, onClick: () => goToTab("documents") };
      break;
    case "ready_first":
      headline = copy.readyFirstHeadline(data.ready);
      body = copy.readyFirstBody;
      primary = { label: copy.previewFirst, onClick: () => setUpdating(true) };
      break;
    case "pending":
      headline = data.nudge ? copy.nudgeHeadline(data.pending) : copy.pendingHeadline(data.pending);
      body = copy.pendingBody;
      primary = { label: copy.previewChanges, onClick: () => setUpdating(true) };
      break;
    case "running":
      headline = run?.kind === "first" ? copy.runningHeadlineFirst : copy.runningHeadline;
      body = copy.runningBody;
      break;
    case "paused_cap": {
      const cap = usd(run?.capUsd ?? run?.spentUsd ?? 0);
      headline =
        run?.progress && run.progress.total > 0
          ? copy.pausedHeadline(run.progress.done, run.progress.total, cap)
          : copy.pausedHeadlineNoProgress(cap);
      body = copy.pausedBody;
      primary = { label: copy.raiseAndContinue, onClick: () => setRaising(true) };
      break;
    }
    case "failed":
      headline = failureHeadline(run?.errorCode ?? null);
      if (run?.errorCode === "no_material") {
        body = copy.failedBodyNoMaterial;
        primary = { label: copy.addDocuments, onClick: onChooseFiles };
      } else {
        body = run?.keptChapters ? copy.failedBodyKept(run.keptChapters) : copy.failedBodyNone;
        primary = run ? { label: copy.tryAgain, onClick: () => continueRun(run) } : null;
      }
      break;
    case "held":
      headline = copy.heldHeadline(chaptersInIssues(issues).length);
      body = copy.heldBody;
      primary = { label: copy.reviewIssues, onClick: () => setReviewing(true) };
      break;
    default:
      if (versionNumber !== null && !live) {
        headline = copy.upToDateHiddenHeadline;
        body = copy.upToDateHiddenBody;
        primary = { label: copy.makeLive, onClick: () => setAskLive(true) };
      } else {
        headline = copy.upToDateHeadline;
        body = copy.upToDateBody;
        primary = { label: copy.addDocuments, onClick: onChooseFiles };
      }
  }

  // An open panel is the next step itself, so the state's button steps aside.
  const panelOpen = updating || reviewing;
  const canStop = view === "running" || view === "paused_cap" || view === "failed";

  return (
    <div className="flex flex-col gap-6" data-testid="handbook-overview" data-view={view}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="text-sm text-typography-700" data-testid="handbook-status-line">
          {copy.statusLine(visibilityWord, versionNumber, shortDate(data.version?.publishedAt))}
        </p>
        <VisibilitySwitch
          slug={slug}
          visibility={data.visibility}
          versionNumber={versionNumber}
          requestLive={askLive}
          onRequestHandled={() => setAskLive(false)}
        />
      </div>

      {!live && versionNumber !== null && view !== "up_to_date" && (
        <div
          className="flex flex-col gap-1 border-l-4 border-neutral-700 bg-neutral-50 px-4 py-3"
          data-testid="handbook-hidden-banner"
        >
          <p className="text-sm text-typography-900">{copy.hiddenBannerTitle}</p>
          <p className="text-xs text-typography-700">{copy.hiddenBannerBody}</p>
        </div>
      )}

      <StepStrip current={stepOf(view)} compact={view !== "empty"} />

      {finished && view !== "running" && (
        <FinishedCard
          run={finished}
          live={live}
          versions={versions}
          onReview={id => goToTab("versions", { version: id })}
          onRestore={setRestoreTarget}
        />
      )}

      <div className="flex flex-col items-start gap-3">
        {alreadyRunning && view === "running" && (
          <p role="status" className="text-sm text-typography-800">
            {en.handbook.preview.inProgress}
          </p>
        )}
        <h2 className="text-2xl text-typography-900" data-testid="handbook-headline">
          {headline}
        </h2>
        {body && <p className="max-w-[70ch] text-sm text-typography-700">{body}</p>}

        {view === "running" && run && <RunProgress run={run} />}

        {(view === "paused_cap" || view === "failed") && run && run.progress && (
          <p className="text-xs text-typography-700" data-testid="handbook-run-spent">
            {en.handbook.progress.spent(
              usd(run.spentUsd),
              run.capUsd === null ? null : usd(run.capUsd),
            )}
          </p>
        )}

        {actionFailed && (
          <p role="alert" className="text-sm text-typography-900">
            {en.handbook.raise.failed}
          </p>
        )}

        {(primary && !panelOpen) || canStop ? (
          <div className="flex flex-wrap items-center gap-3">
            {primary && !panelOpen && (
              <Button
                kind="primary"
                onClick={primary.onClick}
                disabled={resumeState.isLoading}
                data-testid="handbook-primary"
              >
                {primary.label}
              </Button>
            )}
            {canStop && (
              <Button
                kind={view === "running" ? "danger--tertiary" : "ghost"}
                onClick={() => {
                  setStopFailed(false);
                  setStopping(true);
                }}
                data-testid="handbook-stop"
              >
                {copy.stopUpdate}
              </Button>
            )}
          </div>
        ) : null}

        {updating && (
          <UpdatePanel
            slug={slug}
            onClose={() => setUpdating(false)}
            onStarted={already => {
              setUpdating(false);
              setAlreadyRunning(already);
              overview.refetch();
            }}
          />
        )}

        {reviewing && run && (
          <IssuesPanel
            slug={slug}
            run={run}
            issues={issues}
            onOpenChapter={nodeId => goToTab("handbook", { chapter: nodeId })}
            onRaise={() => setRaising(true)}
            onClose={() => setReviewing(false)}
          />
        )}
      </div>

      {view === "empty" && <DropZone onChoose={onChooseFiles} />}

      {view !== "empty" && (
        <dl className="grid grid-cols-2 gap-4 border-t border-neutral-200 pt-4 md:grid-cols-4">
          <Counter label={copy.counters.documents} value={data.documents} />
          <Counter
            label={copy.counters.keyPoints}
            value={data.keyPointsTotal ?? data.keyPoints}
            tip={copy.keyPointsTip}
          />
          <Counter label={copy.counters.chapters} value={data.chapters ?? 0} />
          <Counter label={copy.counters.needAttention} value={attention} />
        </dl>
      )}

      {versionNumber !== null && (
        <section
          className="flex flex-wrap items-center justify-between gap-3 border border-neutral-200 p-4"
          aria-label={copy.flagsHeading}
          data-testid="handbook-flags-card"
        >
          <span className="flex flex-col">
            <span className="text-sm text-typography-900">{copy.flagsHeading}</span>
            <span className="text-xs text-typography-700">{copy.flagsNew(data.flagsNew ?? 0)}</span>
          </span>
          <Button kind="ghost" size="sm" onClick={() => goToTab("handbook", { view: "flags" })}>
            {copy.seeFlags}
          </Button>
        </section>
      )}

      {(attention > 0 || (view === "held" && !reviewing)) && (
        <section
          className="flex flex-col items-start gap-3 border border-neutral-300 bg-neutral-50 p-4"
          aria-label={copy.attentionHeading}
          data-testid="handbook-attention"
        >
          <h3 className="text-base text-typography-900">{copy.attentionHeading}</h3>
          {view === "held" && !reviewing && (
            <div className="flex flex-col items-start gap-1">
              <p className="text-sm text-typography-700">{copy.issuesAttention(issues.length)}</p>
              <Button kind="tertiary" size="sm" onClick={() => setReviewing(true)}>
                {copy.seeIssues}
              </Button>
            </div>
          )}
          {attention > 0 && (
            <div className="flex flex-col items-start gap-1">
              <p className="text-sm text-typography-700">{copy.attentionBody(attention)}</p>
              <Button kind="tertiary" size="sm" onClick={() => goToTab("documents")}>
                {copy.seeDocuments}
              </Button>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={stopping}
        title={en.handbook.cancelDialog.title}
        confirmLabel={en.handbook.cancelDialog.confirm}
        cancelLabel={en.handbook.cancelDialog.keep}
        danger
        isWorking={cancelState.isLoading}
        failure={stopFailed ? en.handbook.cancelDialog.failed : null}
        onClose={() => setStopping(false)}
        onConfirm={() => {
          if (!run) return;
          setStopFailed(false);
          cancel({ slug, id: run.id })
            .unwrap()
            .then(() => setStopping(false))
            .catch(() => setStopFailed(true));
        }}
        testId="handbook-cancel-dialog"
      >
        <p>{en.handbook.cancelDialog.body}</p>
      </ConfirmDialog>

      <RaiseLimitDialog slug={slug} run={raising ? run : null} onClose={() => setRaising(false)} />

      <RestoreDialog
        slug={slug}
        target={restoreTarget}
        nextNumber={(versions[0]?.number ?? 0) + 1}
        bookHidden={!live}
        updateRunning={view === "running"}
        onClose={() => setRestoreTarget(null)}
      />
    </div>
  );
};

/**
 * The last update, for a day after it finished (PLAN §10.4 step 4): "Version 8 is live. 22 updated ·
 * 3 new", or that it made no new version, or that it was stopped and what was kept.
 */
const FinishedCard: React.FC<{
  run: HandbookRun;
  live: boolean;
  versions: HandbookVersionRow[];
  onReview: (versionId: string) => void;
  onRestore: (target: { id: string; number: number }) => void;
}> = ({ run, live, versions, onReview, onRestore }) => {
  const copy = en.handbook.overview;
  if (run.status === "cancelled") {
    return (
      <p
        className="border border-neutral-200 p-4 text-sm text-typography-800"
        data-testid="handbook-finished"
        data-status="cancelled"
      >
        {copy.cancelledNote}
      </p>
    );
  }
  const made = versions.find(v => v.id === run.resultVersionId);
  if (!made) return null;
  if (madeNoNewVersion(run, made)) {
    return (
      <p
        className="border border-neutral-200 p-4 text-sm text-typography-800"
        data-testid="handbook-finished"
        data-status="unchanged"
      >
        {copy.doneNoChange}
      </p>
    );
  }
  const previous = versions.find(v => v.number < made.number && v.status === "superseded");
  return (
    <section
      className="flex flex-col items-start gap-2 border border-neutral-300 p-4"
      data-testid="handbook-finished"
      data-status="done"
    >
      <p className="text-base text-typography-900">
        {live ? copy.doneLive(made.number) : copy.doneHidden(made.number)}{" "}
        <span className="text-typography-700">{summaryLine(made.summary)}</span>
      </p>
      {!live && <p className="text-sm text-typography-700">{copy.doneHiddenBody}</p>}
      <div className="flex flex-wrap gap-2">
        <Button kind="tertiary" size="sm" onClick={() => onReview(made.id)}>
          {copy.reviewChanges}
        </Button>
        {previous && (
          <Button
            kind="ghost"
            size="sm"
            onClick={() => onRestore({ id: previous.id, number: previous.number })}
          >
            {copy.restorePrevious}
          </Button>
        )}
      </div>
    </section>
  );
};

const Counter: React.FC<{ label: string; value: number; tip?: string }> = ({
  label,
  value,
  tip,
}) => (
  <div className="flex flex-col gap-1">
    <dt className="flex h-5 items-center gap-1 text-xs text-typography-600">
      {label}
      {tip && <HelpTip text={tip} name={label} />}
    </dt>
    <dd className="text-2xl text-typography-900">{value.toLocaleString("en-US")}</dd>
  </div>
);
