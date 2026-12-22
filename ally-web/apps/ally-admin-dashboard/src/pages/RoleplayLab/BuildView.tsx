import React, { useEffect, useRef, useState } from "react";

import { Tooltip } from "@ally-ui-mono/ui-shared";
import {
  useAbortRoleplayLabBuildMutation,
  useCreateRoleplayLabBuildMutation,
  useGetRoleplayLabBuildQuery,
  useGetRoleplayLabBuildSuggestionsQuery,
  useGetRoleplayLabBuildsQuery,
  useSayToRoleplayLabBuildMutation,
  useVerifyRoleplayLabBuildMutation,
  useWriteRoleplayLabBriefMutation,
  useSubmitRoleplayLabBuildMutation,
  type BuildActivity,
  type BuildStepState,
  type BuildTurn,
  type LiveTestCase,
  type LiveTestRun,
  type RoleplayLabBuild,
  type RoleplayLabBuildLabel,
  type RoleplayLabBuildSummary,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextInput } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { buildMatches } from "./labSearch";
import { RoleplaySoFar } from "./RoleplaySoFar";

/** How often an open build is re-read while its agent works or its check runs. */
export const BUILD_POLL_MS = 2500;
/** Reads in a row that must miss the builder before the view says so. */
export const OFFLINE_READS = 2;

const fieldClass =
  "w-full rounded-lg border border-border-light bg-white p-2 text-sm text-typography-900 focus:outline-none focus:ring-2 focus:ring-primary-300";

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="cursor-pointer inline-flex items-center" aria-label={label}>
      <TooltipIcon />
    </button>
  </Tooltip>
);

/** The builder writes markdown; show its bold and line breaks, nothing else. */
export const plainMarkdown = (text: string): React.ReactNode[] =>
  text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((piece, i) =>
      piece.startsWith("**") && piece.endsWith("**") && piece.length > 4 ? (
        <strong key={i}>{piece.slice(2, -2)}</strong>
      ) : (
        <React.Fragment key={i}>{piece}</React.Fragment>
      ),
    );

/** The person sent something and the agent, now idle, never answered it. */
export const unanswered = (build: Pick<RoleplayLabBuild, "busy" | "turns">): boolean =>
  !build.busy && build.turns.length > 0 && build.turns[build.turns.length - 1].role === "user";

type StepRow = { key: string; label: string; state: BuildStepState; note?: string };

/** The build's plain steps, the publish step added from whether it is published. */
export const progressRows = (build: RoleplayLabBuild): StepRow[] => {
  const t = en.roleplayLab.build;
  const progress = build.progress;
  if (!progress) return [];
  const yourTurn = build.interrupted ? t.stepState.stoppedPartWay : t.stepState.waitingForYou;
  const rows: StepRow[] = progress.steps.map(step => {
    const waiting = step.state === "waiting";
    const active = step.state === "active";
    if (step.key === "brief" || step.key === "write") {
      return {
        key: step.key,
        label: step.key === "brief" ? t.steps.brief : t.steps.write(progress.title),
        state: step.state,
        note: waiting ? yourTurn : active ? t.stepState.working : undefined,
      };
    }
    if (step.key === "test") {
      const d = step.detail ?? { total: 0, ran: 0, passed: 0 };
      const count = d.ran > 0 ? t.stepState.passCount(d.passed, d.total) : undefined;
      return {
        key: step.key,
        label: t.steps.test(d.total),
        state: step.state,
        note:
          active && progress.doing === "cases"
            ? [t.stepState.testsRunning, count].filter(Boolean).join(" · ")
            : waiting
              ? [count, yourTurn].filter(Boolean).join(" · ")
              : step.state === "todo"
                ? undefined
                : (count ?? (active ? t.stepState.working : t.stepState.notRunYet)),
      };
    }
    return {
      key: step.key,
      label: t.steps.check,
      state: step.state,
      note:
        step.state === "failed"
          ? t.stepState.checkFailed
          : active
            ? build.verify?.status === "running"
              ? t.stepState.checkRunning
              : t.stepState.working
            : waiting
              ? t.stepState.checkWaiting
              : undefined,
    };
  });
  const published = build.status === "published";
  const inReview = build.status === "in_review";
  rows.push({
    key: "publish",
    label: t.steps.publish,
    state: published ? "done" : inReview ? "active" : progress.readyToPublish ? "waiting" : "todo",
    note: published
      ? t.stepState.published
      : inReview
        ? t.stepState.inReview
        : progress.readyToPublish
          ? t.stepState.publishReady
          : undefined,
  });
  return rows;
};

const minutesBetween = (fromMs: number, toMs: number): number =>
  Math.max(0, Math.floor((toMs - fromMs) / 60_000));

type ActivityLines = { now: string; since?: string; next?: string; stuck?: string };

/** What the builder is doing now and next, and whether it seems stuck, in plain words. */
export const activityLines = (
  activity: BuildActivity,
  build: RoleplayLabBuild,
  nowMs: number,
): ActivityLines => {
  const t = en.roleplayLab.build;
  const named = (title: string | null, id: string) => `“${title ?? id}”`;
  const tested = (build.progress?.steps.find(s => s.key === "test")?.detail?.ran ?? 0) > 0;
  const now =
    activity.now === "retest"
      ? t.now.retest(activity.cases.map(c => named(c.title, c.id)).join(", "))
      : t.now[activity.now];
  const next: Partial<Record<BuildActivity["now"], string>> = {
    reading: tested ? undefined : t.next.firstTest,
    writing: t.next.firstTest,
    tests: tested ? t.next.retest : t.next.firstTest,
    fixing: t.next.retest,
    tidy: tested ? t.next.retest : t.next.firstTest,
    precheck: t.next.cases,
    cases: t.next.fix,
    retest: t.next.allOnce,
    check: t.next.publish,
  };
  const stuck = activity.stuck;
  return {
    now,
    since: activity.sinceMs
      ? t.now.forDuration(t.duration(minutesBetween(activity.sinceMs, nowMs)))
      : undefined,
    next: next[activity.now],
    stuck: !stuck
      ? undefined
      : stuck.kind === "retest"
        ? t.stuck.retest(stuck.title ?? stuck.id, stuck.times)
        : stuck.kind === "tidy"
          ? t.stuck.tidy(stuck.times)
          : t.stuck.quiet(stuck.minutes),
  };
};

const STEP_MARK: Record<BuildStepState, { mark: string; className: string }> = {
  done: { mark: "✓", className: "text-success-700" },
  active: { mark: "◌", className: "text-primary-700 animate-pulse" },
  waiting: { mark: "●", className: "text-warning-700" },
  failed: { mark: "✕", className: "text-destructive-700" },
  todo: { mark: "○", className: "text-typography-400" },
};

/** One case's runs as marks: passed, failed, playing now, still to play, or skipped. */
export const runMarks = (c: LiveTestCase, runs: number): string[] => {
  const marks = c.marks.split("").map(m => (m === "p" ? "pass" : "fail"));
  const playing = Array.from({ length: c.running }, () => "playing");
  const left = Math.max(0, runs - marks.length - playing.length - c.skipped);
  return [
    ...marks,
    ...playing,
    ...Array.from({ length: left }, () => "todo"),
    ...Array.from({ length: c.skipped }, () => "skipped"),
  ];
};

const MARK: Record<string, { mark: string; className: string; label: string }> = {
  pass: { mark: "●", className: "text-success-700", label: "passed" },
  fail: { mark: "✕", className: "text-destructive-700", label: "failed" },
  playing: { mark: "◌", className: "text-primary-700 animate-pulse", label: "playing" },
  todo: { mark: "○", className: "text-typography-300", label: "to play" },
  skipped: { mark: "–", className: "text-typography-300", label: "skipped" },
};

/** The header line of a test run: its round, calls done and time left, or its tally. */
export const liveHeadline = (live: LiveTestRun): string => {
  const t = en.roleplayLab.build.live;
  if (live.finished) {
    return t.finished(live.cases.filter(c => c.passed).length, live.cases.length);
  }
  const head =
    live.round != null
      ? t.running(live.round, live.runs, live.played, live.calls)
      : t.runningNoRound(live.played, live.calls);
  return live.etaS != null ? `${head} · ${t.left(Math.round(live.etaS / 60))}` : head;
};

export const LiveTestPanel: React.FC<{ live: LiveTestRun }> = ({ live }) => {
  const t = en.roleplayLab.build.live;
  const share = live.calls > 0 ? Math.min(1, (live.played + live.skipped) / live.calls) : 0;
  return (
    <div className="mt-3" data-testid="live-test-run">
      <h4 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
        {t.heading} <Help label={t.help} />
      </h4>
      <p className="mt-1 text-sm text-typography-900">{liveHeadline(live)}</p>
      <div
        className="mt-1 h-1.5 w-full overflow-hidden rounded bg-border-light"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={live.calls}
        aria-valuenow={live.played + live.skipped}
        aria-label={t.heading}
      >
        <div
          className="h-full bg-primary-600 transition-[width] duration-500"
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
      {live.skipped > 0 && !live.finished && (
        <p className="mt-1 text-xs text-typography-500">{t.skipped(live.skipped)}</p>
      )}
      <ul className="mt-2 flex flex-col gap-0.5" aria-label={t.heading}>
        {live.cases.map(c => {
          const state = c.passed
            ? "passed"
            : c.failed
              ? "failed"
              : c.running > 0
                ? "playing"
                : "waiting";
          return (
            <li key={c.id} data-state={state} className="flex items-center gap-2 text-xs">
              <span className="flex shrink-0 gap-0.5 font-mono" aria-label={t.caseState[state]}>
                {runMarks(c, live.runs).map((m, i) => (
                  <span key={i} aria-hidden className={MARK[m].className} title={MARK[m].label}>
                    {MARK[m].mark}
                  </span>
                ))}
              </span>
              <span
                className={
                  state === "failed"
                    ? "text-destructive-700"
                    : state === "passed"
                      ? "text-typography-700"
                      : "text-typography-900"
                }
              >
                {c.title ?? c.id}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export const BuildProgressCard: React.FC<{ build: RoleplayLabBuild; nowMs?: number }> = ({
  build,
  nowMs = Date.now(),
}) => {
  const t = en.roleplayLab.build;
  const rows = progressRows(build);
  if (rows.length === 0) return null;
  const activity = build.busy ? build.progress?.activity : null;
  const lines = activity ? activityLines(activity, build, nowMs) : null;
  const testStep = build.progress?.steps.find(s => s.key === "test");
  const live = testStep?.detail?.live ?? null;
  const running = live != null && !live.finished;
  // A run in progress shows every case call by call; the last run's list would be out of date.
  const failing =
    testStep && testStep.state !== "done" && !running ? (testStep.detail?.failing ?? []) : [];
  const started = Date.parse(build.createdAt);
  return (
    <div className="rounded-lg border border-border-light bg-white p-3" aria-live="polite">
      <h3 className="mb-2 flex items-center gap-1 text-xs font-semibold text-typography-500">
        {t.progress} <Help label={t.progressHelp} />
        {build.busy && !Number.isNaN(started) && (
          <span className="ml-auto font-normal">
            {t.elapsed(t.duration(minutesBetween(started, nowMs)))}
          </span>
        )}
      </h3>
      <ol className="flex flex-col gap-1.5" aria-label={t.progress}>
        {rows.map(row => {
          const mark = STEP_MARK[row.state];
          return (
            <li key={row.key} data-state={row.state} className="flex items-start gap-2 text-sm">
              <span aria-hidden className={`w-4 text-center font-semibold ${mark.className}`}>
                {mark.mark}
              </span>
              <span className="flex flex-col">
                <span
                  className={
                    row.state === "todo" ? "text-typography-400" : "text-typography-900 font-medium"
                  }
                >
                  {row.label}
                </span>
                {row.note && <span className="text-xs text-typography-500">{row.note}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {live && <LiveTestPanel live={live} />}
      {failing.length > 0 && (
        <div className="mt-3">
          <h4 className="text-xs font-semibold text-typography-500">{t.failing.heading}</h4>
          <ul className="mt-1 flex flex-col gap-1" aria-label={t.failing.heading}>
            {failing.map(f => (
              <li key={f.id} className="text-sm text-typography-900">
                <span aria-hidden className="mr-1 text-destructive-700">
                  ✕
                </span>
                {f.title ?? f.id}
                {f.runs != null && f.passes != null && f.needed != null && (
                  <span className="ml-2 text-xs text-typography-500">
                    {t.failing.runs(f.passes, f.runs, f.needed)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {lines && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 border-t border-border-light pt-2 text-sm">
          <dt className="font-semibold text-typography-700">{t.now.label}</dt>
          <dd className="text-typography-900">
            {lines.now}
            {lines.since && <span className="text-typography-500"> · {lines.since}</span>}
          </dd>
          {lines.next && (
            <>
              <dt className="font-semibold text-typography-700">{t.now.next}</dt>
              <dd className="text-typography-700">{lines.next}</dd>
            </>
          )}
        </dl>
      )}
      {lines?.stuck && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-warning-50 px-2 py-1.5 text-sm text-warning-800"
        >
          {lines.stuck}
        </p>
      )}
    </div>
  );
};

const Turn: React.FC<{ turn: BuildTurn; showTools: boolean }> = ({ turn, showTools }) => {
  const t = en.roleplayLab.build;
  if (turn.lab) {
    return (
      <li className="flex justify-center">
        <p
          role="note"
          className={`max-w-[75ch] rounded-lg px-3 py-1.5 text-center text-xs ${
            turn.lab.kind === "halted"
              ? "bg-warning-50 text-warning-700"
              : "bg-neutral-50 text-typography-500"
          }`}
        >
          <span className="font-semibold">{t.labNote}</span> · {turn.lab.text}
        </p>
      </li>
    );
  }
  const mine = turn.role === "user";
  return (
    <li className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
      <span className="text-xs text-typography-500">{mine ? t.you : t.builder}</span>
      {turn.text && (
        <div
          className={`max-w-[75ch] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
            mine ? "bg-primary-50 text-typography-900" : "bg-neutral-50 text-typography-900"
          }`}
        >
          {plainMarkdown(turn.text)}
        </div>
      )}
      {showTools && turn.tools.length > 0 && (
        <details className="max-w-[75ch] text-xs text-typography-500">
          <summary className="cursor-pointer">{t.tools(turn.tools.length)}</summary>
          <ul className="pl-4 pt-1 flex flex-col gap-0.5">
            {turn.tools.map((tool, i) => (
              <li key={i} className="font-mono break-all">
                {tool.tool} · {tool.text}
              </li>
            ))}
          </ul>
        </details>
      )}
      {turn.error && turn.error !== "MessageAbortedError" && (
        <p role="alert" className="text-xs text-destructive-700">
          {t.failed(turn.error)}
        </p>
      )}
    </li>
  );
};

/**
 * One-click replies under the builder's last message while it waits for the trainer (an OK on the
 * brief or the plan, an answer to its question). A click sends the reply as it is.
 */
export const SuggestedReplies: React.FC<{
  id: string;
  turn: string;
  disabled: boolean;
  onSend: (text: string) => void;
}> = ({ id, turn, disabled, onSend }) => {
  const t = en.roleplayLab.build.suggestions;
  const { data } = useGetRoleplayLabBuildSuggestionsQuery({ id, turn });
  if (!data || data.turn !== turn || data.replies.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5" aria-label={t.label} role="group">
      <span className="text-xs font-semibold text-typography-500">{t.label}</span>
      <div className="flex flex-wrap gap-2">
        {data.replies.map(reply => (
          <button
            key={reply}
            type="button"
            disabled={disabled}
            onClick={() => onSend(reply)}
            className="rounded-full border border-primary-200 bg-primary-50 px-3 py-1.5 text-left text-sm text-primary-800 hover:bg-primary-100 disabled:opacity-50"
          >
            {reply}
          </button>
        ))}
      </div>
    </div>
  );
};

const Conversation: React.FC<{ id: string; onOpenReview?: (reviewId: string) => void }> = ({
  id,
  onOpenReview,
}) => {
  const t = en.roleplayLab.build;
  const [polling, setPolling] = useState(true);
  const {
    data: read,
    fulfilledTimeStamp,
    isLoading,
    isError,
    refetch,
  } = useGetRoleplayLabBuildQuery(id, {
    pollingInterval: polling ? BUILD_POLL_MS : 0,
  });
  // One read that misses the builder (its agent busy for a moment) is a blip:
  // keep showing the last live read, and call it unreachable only when
  // OFFLINE_READS in a row miss. Counted per fetch, since identical offline
  // answers come back as the same object.
  const [offlineReads, setOfflineReads] = useState(0);
  const [lastLive, setLastLive] = useState<typeof read>(undefined);
  useEffect(() => {
    if (!read) return;
    if (read.offline) setOfflineReads(n => n + 1);
    else {
      setOfflineReads(0);
      setLastLive(read);
    }
  }, [read, fulfilledTimeStamp]);
  const data = read?.offline && lastLive && offlineReads < OFFLINE_READS ? lastLive : read;
  const [say, { isLoading: sending, isError: sendFailed, error: sendError }] =
    useSayToRoleplayLabBuildMutation();
  const [abort] = useAbortRoleplayLabBuildMutation();
  const [verify, { isLoading: verifying }] = useVerifyRoleplayLabBuildMutation();
  const [submit, { data: submitted, isLoading: submitting, error: submitError }] =
    useSubmitRoleplayLabBuildMutation();
  const [draft, setDraft] = useState("");
  const [showTools, setShowTools] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const checking = data?.verify?.status === "running";
  const published = data?.status === "published";
  const inReview = data?.status === "in_review";
  const frozen = published || inReview || Boolean(data?.offline);
  const sentBack =
    data?.status === "open" && data.review?.status === "rejected" ? data.review : null;
  useEffect(() => {
    // Offline keeps polling too, so the view comes back on its own.
    setPolling(!data || data.busy || Boolean(data.offline) || checking || sending);
  }, [data, checking, sending]);
  const turnCount = data?.turns.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [turnCount, data?.busy]);

  if (isLoading) return <p className="text-sm text-typography-500">…</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  // The builder's last message, when it is waiting for the trainer to answer it.
  const lastTurn = data.turns[data.turns.length - 1];
  const waitingOn =
    !data.busy &&
    !frozen &&
    !data.interrupted &&
    !unanswered(data) &&
    lastTurn?.role === "assistant" &&
    Boolean(lastTurn.text?.trim())
      ? lastTurn.id
      : null;

  const send = async (words?: string) => {
    const text = (words ?? draft).trim();
    if (!text) return;
    try {
      await say({ id, text }).unwrap();
      if (words === undefined) setDraft("");
      setPolling(true);
    } catch {
      // The error note below says so; the draft stays.
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
      <section aria-label={data.title} className="flex min-h-[28rem] flex-col gap-3">
        <h2 className="text-base font-semibold text-typography-900">{data.title}</h2>
        <BuildProgressCard build={data} />
        <div className="flex items-center gap-1">
          <Button kind="tertiary" size="sm" onClick={() => setShowTools(on => !on)}>
            {showTools ? t.hideDetails : t.showDetails}
          </Button>
          <Help label={t.detailsHelp} />
        </div>
        <ol className="flex flex-col gap-3 overflow-y-auto max-h-[60vh] pr-1">
          {data.turns.length === 0 && <p className="text-sm text-typography-500">{t.first}</p>}
          {data.turns
            .filter(
              turn =>
                showTools ||
                turn.role === "user" ||
                Boolean(turn.text) ||
                Boolean(turn.error && turn.error !== "MessageAbortedError"),
            )
            .map(turn => (
              <Turn key={turn.id} turn={turn} showTools={showTools} />
            ))}
          <div ref={end} />
        </ol>
        {published && (
          <p role="status" className="text-sm text-typography-500">
            {t.publishedBuild}
          </p>
        )}
        {inReview && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 text-sm text-typography-500"
          >
            <span>{t.inReviewBuild}</span>
            {data.review && onOpenReview && (
              <Button kind="tertiary" size="sm" onClick={() => onOpenReview(data.review!.id)}>
                {t.openReview}
              </Button>
            )}
          </div>
        )}
        {sentBack && (
          <div className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm">
            <p className="font-semibold text-typography-900">
              {t.sentBack(sentBack.decidedBy?.split("@")[0] ?? "a reviewer")}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-typography-900">{sentBack.reason}</p>
          </div>
        )}
        {data.offline && (
          <p role="alert" className="text-sm text-destructive-700">
            {t.offline}
          </p>
        )}
        {data.busy ? (
          <div className="flex items-center gap-3 text-sm text-typography-500" aria-live="polite">
            <span>{t.working}</span>
            <Button kind="tertiary" size="sm" onClick={() => void abort(id)}>
              {t.stop}
            </Button>
          </div>
        ) : data.interrupted ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive-700">
            <span>{t.interrupted}</span>
            <Button
              kind="tertiary"
              size="sm"
              disabled={sending}
              onClick={() => void send(t.carryOnMessage)}
            >
              {t.carryOn}
            </Button>
          </div>
        ) : (
          unanswered(data) && (
            <p role="alert" className="text-sm text-destructive-700">
              {t.noAnswer}
            </p>
          )
        )}
        {waitingOn && (
          <SuggestedReplies
            id={id}
            turn={waitingOn}
            disabled={sending}
            onSend={reply => void send(reply)}
          />
        )}
        <div className="flex flex-col gap-2">
          <textarea
            className={fieldClass}
            disabled={frozen}
            rows={3}
            value={draft}
            maxLength={8000}
            placeholder={t.messagePlaceholder}
            aria-label={t.messagePlaceholder}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
            }}
          />
          <div className="flex items-center gap-3">
            <Button
              kind="primary"
              size="sm"
              disabled={!draft.trim() || sending || data.busy || frozen}
              onClick={() => void send()}
            >
              {t.send}
            </Button>
            {sendFailed && (
              <span role="alert" className="text-xs text-destructive-700">
                {(sendError as { data?: { message?: string } } | undefined)?.data?.message ??
                  t.sendFailed}
              </span>
            )}
            {data.costUsd > 0 && (
              <span className="text-xs text-typography-500">{t.cost(data.costUsd)}</span>
            )}
          </div>
        </div>
      </section>
      <aside className="flex flex-col gap-4 text-sm">
        <div>
          <RoleplaySoFar id={id} sha={data.previewSha} />
          {!data.roleplay && data.code && (
            <p className="text-xs text-typography-500">{t.codeKept(data.code)}</p>
          )}
          {data.codeProblem && (
            <p role="alert" className="mt-1 text-xs text-destructive-700">
              {data.codeProblem}
            </p>
          )}
        </div>
        {showTools && (
          <div>
            <h3 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
              {t.files} <Help label={t.filesHelp} />
            </h3>
            {data.files.length === 0 ? (
              <p className="text-typography-500">{t.noFiles}</p>
            ) : (
              <ul className="flex flex-col gap-0.5 font-mono text-xs text-typography-900">
                {data.files.map(file => (
                  <li key={file.path} className="break-all">
                    {file.status} {file.path.replace(/^ally-ai-learn\//, "")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-1">
            <Button
              kind="secondary"
              size="sm"
              disabled={!data.roleplay || data.busy || checking || verifying || frozen}
              onClick={() => {
                void verify(id);
                setPolling(true);
              }}
            >
              {checking || verifying ? t.checking : t.check}
            </Button>
            <Help label={t.checkHelp} />
          </div>
          {data.verify?.status === "done" && (
            <div className="w-full">
              <p
                className={`text-sm font-semibold ${data.verify.ok ? "text-success-700" : "text-destructive-700"}`}
              >
                {data.verify.ok ? t.ready : t.notReady}
              </p>
              <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-neutral-50 p-2 text-xs text-typography-900">
                {data.verify.markdown}
              </pre>
            </div>
          )}
        </div>
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-1">
            <Button
              kind="primary"
              size="sm"
              disabled={
                !(data.verify?.status === "done" && data.verify.ok) ||
                data.busy ||
                frozen ||
                submitting
              }
              onClick={() => void submit(id)}
            >
              {submitting ? t.submitting : t.submit}
            </Button>
            <Help label={t.submitHelp} />
          </div>
          {submitted && (
            <p role="status" className="text-sm text-success-700">
              {t.submitted}
            </p>
          )}
          {submitError && (
            <p role="alert" className="text-sm text-destructive-700">
              {(submitError as { data?: { message?: string } }).data?.message ?? t.submitFailed}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
};

/**
 * "Write the brief with AI", beside Start: a trainer types a rough idea and gets a brief that
 * covers what the builder would otherwise ask about first, reads and edits it, and starts the
 * build with it as their first message. Nothing is built until they start.
 */
export const BriefWriter: React.FC<{
  starting: boolean;
  onStart: (title: string, brief: string) => void;
  onClose: () => void;
}> = ({ starting, onStart, onClose }) => {
  const t = en.roleplayLab.build.briefWriter;
  const [idea, setIdea] = useState("");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [write, { isLoading: writing, isError: writeFailed }] = useWriteRoleplayLabBriefMutation();

  const draft = async () => {
    try {
      const written = await write({ idea: idea.trim() }).unwrap();
      setTitle(written.title);
      setBrief(written.brief);
    } catch {
      // The error note says so.
    }
  };

  return (
    <section
      aria-label={t.heading}
      className="flex flex-col gap-3 rounded-xl border border-border-light bg-neutral-50 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-typography-900">{t.heading}</h3>
        <Button kind="tertiary" size="sm" onClick={onClose}>
          {t.close}
        </Button>
      </div>
      <label className="text-xs font-semibold text-typography-500" htmlFor="brief-idea">
        {t.ideaLabel}
      </label>
      <textarea
        id="brief-idea"
        className={fieldClass}
        rows={3}
        maxLength={4000}
        value={idea}
        placeholder={t.ideaPlaceholder}
        onChange={event => setIdea(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          kind={brief ? "secondary" : "primary"}
          size="sm"
          disabled={writing || idea.trim().length < 3}
          onClick={() => void draft()}
        >
          {writing ? t.writing : brief ? t.rewrite : t.write}
        </Button>
        {writing && <span className="text-xs text-typography-500">{t.writingHint}</span>}
      </div>
      {writeFailed && (
        <p role="alert" className="text-xs text-destructive-700">
          {t.writeFailed}
        </p>
      )}
      {brief && (
        <>
          <label className="text-xs font-semibold text-typography-500" htmlFor="brief-title">
            {en.roleplayLab.build.newTitle}
          </label>
          <input
            id="brief-title"
            className={fieldClass}
            maxLength={120}
            value={title}
            onChange={event => setTitle(event.target.value)}
          />
          <label className="text-xs font-semibold text-typography-500" htmlFor="brief-text">
            {t.briefLabel}
          </label>
          <p className="text-xs text-typography-500">{t.briefHint}</p>
          <textarea
            id="brief-text"
            className={`${fieldClass} font-normal leading-relaxed`}
            rows={16}
            maxLength={8000}
            value={brief}
            onChange={event => setBrief(event.target.value)}
          />
          <div>
            <Button
              kind="primary"
              size="sm"
              disabled={starting || writing || !brief.trim()}
              onClick={() => onStart(title.trim(), brief.trim())}
            >
              {starting ? en.roleplayLab.build.starting : t.start}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};

/** The label's colours: done in green, the person's turn in amber, the rest quiet. */
const LABEL_CLASS: Record<RoleplayLabBuildLabel, string> = {
  not_started: "bg-neutral-50 text-typography-500",
  building: "bg-primary-50 text-primary-700",
  waiting: "bg-warning-50 text-warning-700",
  ready: "bg-success-50 text-success-700",
  in_review: "bg-primary-50 text-primary-700",
  sent_back: "bg-warning-50 text-warning-700",
  published: "bg-success-50 text-success-700",
};

/** A build's label, as ally-be gives it; from its status alone when ally-be gives none. */
export const labelOf = (build: RoleplayLabBuildSummary): RoleplayLabBuildLabel | null => {
  if (build.label !== undefined) return build.label;
  if (build.status === "published") return "published";
  if (build.status === "in_review") return "in_review";
  if (build.review?.status === "rejected") return "sent_back";
  return null;
};

export const BuildLabelTag: React.FC<{ build: RoleplayLabBuildSummary }> = ({ build }) => {
  const label = labelOf(build);
  if (!label) return null;
  return (
    <span className={`ml-2 rounded px-1.5 text-xs ${LABEL_CLASS[label]}`}>
      {en.roleplayLab.build.labels[label]}
    </span>
  );
};

/**
 * The Lab's Build tab: a person describes a roleplay and a coding agent writes it, asking
 * about the brief first (ally-ai-learn's builds.py drives OpenCode; ally-be keeps each build,
 * its chat and its files). The chat re-reads the build while the agent works. "Check the
 * build" runs the Lab's own checks; once they pass on the files as they are, "Send for review"
 * freezes them in the Review tab, where approving makes the roleplay's next version, which the
 * voice worker loads: no pull request or release.
 */
export const BuildView: React.FC<{
  open: string | null;
  onOpen: (id: string) => void;
  onOpenReview?: (reviewId: string) => void;
}> = ({ open, onOpen, onOpenReview }) => {
  const t = en.roleplayLab.build;
  const { data, isLoading, error, refetch } = useGetRoleplayLabBuildsQuery();
  const [create, { isLoading: creating, isError: createFailed }] =
    useCreateRoleplayLabBuildMutation();
  const [title, setTitle] = useState("");
  const [say] = useSayToRoleplayLabBuildMutation();
  const [writingBrief, setWritingBrief] = useState(false);
  const [briefLost, setBriefLost] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const off = (error as { status?: number } | undefined)?.status === 404;
  if (isLoading) return <p className="text-sm text-typography-500">…</p>;
  if (off) return <p className="text-sm text-typography-500">{t.off}</p>;
  if (error || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  const shownBuilds = data.builds.filter(build => buildMatches(build, search));

  const start = async (name: string = title.trim(), brief?: string) => {
    try {
      const made = await create({ title: name }).unwrap();
      setTitle("");
      setBriefLost(null);
      if (brief) {
        try {
          await say({ id: made.id, text: brief }).unwrap();
          setWritingBrief(false);
        } catch {
          // The build started without it: keep the brief on screen to paste into its chat.
          setBriefLost(brief);
        }
      }
      onOpen(made.id);
    } catch {
      // The error note says so.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-typography-500 max-w-[80ch]">{t.intro}</p>
      {writingBrief && data.builderOn !== false && (
        <BriefWriter
          starting={creating}
          onStart={(name, brief) => void start(name, brief)}
          onClose={() => setWritingBrief(false)}
        />
      )}
      {briefLost && (
        <div role="alert" className="flex flex-col gap-1 rounded-lg bg-warning-50 p-3">
          <p className="text-sm text-warning-700">{t.briefWriter.notSent}</p>
          <pre className="whitespace-pre-wrap text-xs text-typography-700">{briefLost}</pre>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label={en.roleplayLab.views.build} className="flex flex-col gap-3">
          {data.builderOn === null && (
            <p role="status" className="text-xs text-typography-500">
              {t.notAnswering}
            </p>
          )}
          {data.builderOn === false ? (
            <div role="status" className="flex flex-col gap-1">
              <p className="text-sm font-semibold">{t.off}</p>
              <p className="text-sm text-typography-500">{t.offHint}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-typography-500" htmlFor="new-build">
                {t.newTitle}
              </label>
              <input
                id="new-build"
                className={fieldClass}
                value={title}
                maxLength={120}
                placeholder={t.newPlaceholder}
                onChange={event => setTitle(event.target.value)}
              />
              <Button kind="primary" size="sm" disabled={creating} onClick={() => void start()}>
                {creating ? t.starting : t.start}
              </Button>
              {!writingBrief && (
                <Button kind="tertiary" size="sm" onClick={() => setWritingBrief(true)}>
                  {t.briefWriter.open}
                </Button>
              )}
              {createFailed && (
                <p role="alert" className="text-xs text-destructive-700">
                  {t.startFailed}
                </p>
              )}
            </div>
          )}
          {data.builds.length > 0 && (
            <TextInput
              id="roleplay-lab-build-search"
              labelText={t.search}
              hideLabel
              placeholder={t.searchPlaceholder}
              value={search}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setSearch(event.target.value)
              }
            />
          )}
          {data.builds.length === 0 ? (
            data.builderOn === false ? null : (
              <p className="text-sm text-typography-500">{t.empty}</p>
            )
          ) : shownBuilds.length === 0 ? (
            <p className="text-sm text-typography-500">{t.noMatch(search.trim())}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {shownBuilds.map(build => (
                <li key={build.id}>
                  <button
                    type="button"
                    aria-current={open === build.id}
                    onClick={() => onOpen(build.id)}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                      open === build.id ? "bg-primary-50" : "hover:bg-neutral-50"
                    }`}
                  >
                    <span className="block text-typography-900">
                      {build.title}
                      <BuildLabelTag build={build} />
                    </span>
                    <span className="block text-xs text-typography-500">
                      {build.roleplay?.code ? `${build.roleplay.code} · ` : ""}
                      {t.by(build.createdBy.split("@")[0], formatDateTime(build.createdAt))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>
        {open ? (
          <Conversation key={open} id={open} onOpenReview={onOpenReview} />
        ) : (
          <p className="text-sm text-typography-500">{t.pick}</p>
        )}
      </div>
    </div>
  );
};
