import React from "react";

import { Link, useParams } from "react-router-dom";

import {
  type HubAgentRun,
  type HubAgentRunDetail,
  useGetHubAgentRunQuery,
  useGetHubAgentRunsQuery,
} from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { InlineLoading } from "../HubControls";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { SettingsHead, SettingsPage } from "./SettingsParts";

const c = hubAgentCopy.settings;
const r = hubAgentCopy.run;

export const usd = (n: number | null | undefined) => (n ?? 0).toFixed(2);
const IST = "Asia/Kolkata";
const when = (at: string | null) =>
  at
    ? new Date(at).toLocaleString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: IST,
      })
    : "";

/** "today at 09:00", "yesterday at 09:00" or "on 21 Dec at 09:00", in India time. */
export const lastRunAt = (at: string, now = new Date()): string => {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: IST });
  const ran = new Date(at);
  const time = ran.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: IST,
  });
  if (day(ran) === day(now)) return c.todayAt(time);
  if (day(ran) === day(new Date(now.getTime() - 86_400_000))) return c.yesterdayAt(time);
  return c.dayAt(
    ran.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: IST }),
    time,
  );
};

/** A run's result in a line: drafts written, or why it stopped. */
export const runResult = (run: HubAgentRun, written: number): string =>
  run.status === "running"
    ? r.status.running
    : run.status === "finished" && written > 0
      ? r.result(written)
      : (r.stopReasons[run.stopReason ?? ""] ?? r.status[run.status] ?? run.status);

/** A dropped draft's reason in plain words: the Hub's own checks are translated; the agent's kept. */
const droppedReason = (d: { reason: string; by: "agent" | "gate" }): string => {
  if (d.by === "agent")
    return d.reason
      .replace(/^not a good opportunity by our definitions: /, "")
      .replace(/; nobody was asked: .*$/s, "");
  const x = r.dropped;
  const quoted = /"([^"]+)"/.exec(d.reason)?.[1] ?? "";
  if (d.reason.startsWith("below the evidence bar")) return x.evidence;
  if (d.reason.startsWith("a duplicate of")) return x.duplicate(quoted);
  if (d.reason.startsWith("close to")) return x.rejected(quoted);
  if (d.reason.startsWith("the reviewer found claims")) return x.unsupported;
  if (d.reason.startsWith("the reviewer found it repeats")) return x.repeats;
  if (d.reason.startsWith("the reviewer found it fits no strategy")) return x.strategy;
  if (d.reason.startsWith("a second draft for the same theme")) return x.sameTheme;
  if (d.reason.startsWith("over the exploration share")) return x.exploration;
  if (d.reason.startsWith("over this run's limit")) return x.limit;
  return x.checks;
};

const startedBy = (run: HubAgentRun): string =>
  run.trigger === "schedule"
    ? c.runs.weekly
    : run.trigger === "new_notes"
      ? c.runs.newNotes
      : run.trigger === "daily_min"
        ? c.runs.dailyMin
        : run.trigger === "candidate"
          ? c.runs.candidate
          : c.runs.runBy(run.requestedBy?.name ?? c.history.someone);

const HEAD =
  "border-0 border-b border-solid border-border-medium p-2 text-left text-sm font-medium text-typography-700";
const CELL = "border-0 border-b border-solid border-border-light p-2";

/** Settings › Agent › All runs (12-25): each run, what came of it and what it spent. */
export const HubAgentRuns: React.FC = () => {
  const { data, isLoading, isError } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  return (
    <SettingsPage testId="hub-agent-runs">
      <Link to={hubPath.settings("agent")} className="self-start text-sm text-primary-500">
        ← {c.runs.back}
      </Link>
      <SettingsHead title={c.runs.title} intro={c.runs.intro} />
      {isLoading ? (
        <InlineLoading description="" />
      ) : isError && !data ? (
        <p role="alert" className="m-0 text-base">
          {c.runs.failed}
        </p>
      ) : !data?.runs.length ? (
        <p className="m-0 text-base">{c.runs.none}</p>
      ) : (
        <>
          <p className="m-0 text-sm text-typography-700">
            {c.spent(usd(data.monthSpentUsd), String(data.monthlyUsd))}{" "}
            {c.runs.waiting(data.openDrafts, data.queueMax)}
          </p>
          <div className="overflow-x-auto border border-solid border-border-medium bg-white px-2">
            <table className="w-full border-collapse text-base max-md:text-sm">
              <thead>
                <tr>
                  <th className={HEAD}>{c.runs.when}</th>
                  <th className={HEAD}>{c.runs.by}</th>
                  <th className={HEAD}>{c.runs.result}</th>
                  <th className={`${HEAD} text-right`}>{c.runs.spend}</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.map(run => (
                  <tr key={run.id} data-testid="hub-agent-run-row">
                    <td className={CELL}>
                      <Link to={hubPath.hubAgentRun(run.id)} className="text-primary-500">
                        {when(run.startedAt)}
                      </Link>
                    </td>
                    <td className={`${CELL} text-typography-700`}>{startedBy(run)}</td>
                    <td className={CELL}>{runResult(run, run.written ?? 0)}</td>
                    <td className={`${CELL} text-right`}>
                      {run.spendUsd == null ? "–" : `$${usd(run.spendUsd)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="m-0 text-sm text-typography-700">{c.runs.skippedNote}</p>
    </SettingsPage>
  );
};

const DraftRows: React.FC<{ drafts: HubAgentRunDetail["drafts"] }> = ({ drafts }) => (
  <ul className="m-0 list-none border-0 border-t border-solid border-border-light p-0">
    {drafts.map(d => (
      <li
        key={d.id}
        data-testid="hub-agent-run-draft"
        className="flex flex-wrap gap-x-4 gap-y-1 border-0 border-b border-solid border-border-light py-3 text-sm"
      >
        <Link
          to={hubPath.generatedDraft(d.id)}
          className="min-w-0 flex-[1_1_240px] font-medium text-typography-900"
        >
          {d.title}
        </Link>
        <span className="text-typography-700">
          {Object.entries(d.signalMix ?? {})
            .map(([k, n]) => hubAgentCopy.draft.mix(k, n))
            .join(", ")}
          {d.exploration ? ` · ${hubAgentCopy.draft.trying}` : ""}
        </span>
        <span className="w-56">{d.code ?? hubAgentCopy.draft.states[d.state] ?? d.state}</span>
      </li>
    ))}
  </ul>
);

/**
 * Chunk 13g (canvas "A run's report"): what one run read, the drafts it wrote, those it didn't
 * write and why, and what it is watching. Plain words: stop reasons and sources are translated.
 */
export const HubAgentRunPage: React.FC = () => {
  const { id = "" } = useParams();
  const { data: run, isLoading, isError } = useGetHubAgentRunQuery(id, { skip: !id });
  if (isLoading) return <InlineLoading description="" />;
  if (isError || !run) return <p className="m-0 text-sm">{r.notFound}</p>;
  // An idea waiting for an answer isn't written up yet.
  const waiting = run.drafts.filter(d => d.state === "waiting");
  const written = run.drafts.filter(d => d.state !== "dropped" && d.state !== "waiting");
  const notWritten = [
    ...(run.report?.stopped ?? []).map(x => ({
      title: x.title || hubAgentCopy.draft.subject(""),
      why: x.kind === "same_as" ? r.stoppedSame(x.code) : r.stoppedNotAProblem,
    })),
    ...(run.report?.dropped ?? []).map(d => ({
      title: d.title || hubAgentCopy.draft.subject(d.themeKey),
      why: droppedReason(d),
    })),
  ];
  const watching = run.report?.watching ?? [];
  const figures: [string, string][] = [
    [String(run.inputCounts.notes ?? 0), r.figures.notes],
    [String(run.inputCounts.opportunities ?? 0), r.figures.opportunities],
    [String(written.length), r.figures.written],
    [run.spendUsd == null ? "—" : `$${usd(run.spendUsd)}`, r.figures.spent(usd(run.capUsd))],
  ];
  return (
    <div className="flex max-w-[1120px] flex-col gap-5" data-testid="hub-agent-run">
      <div className="flex flex-col gap-1">
        <Link to={hubPath.hubAgentRuns()} className="self-start text-sm text-primary-500">
          ← {r.back}
        </Link>
        <h2 className="m-0 font-serif text-xl font-normal">
          {r.title(
            run.trigger === "schedule"
              ? r.weeklyRun
              : run.trigger === "new_notes"
                ? r.newNotesRun
                : run.trigger === "daily_min"
                  ? r.dailyMinRun
                  : r.manualRun,
            when(run.startedAt),
          )}
        </h2>
        <span className="text-sm text-typography-700">{runResult(run, written.length)}</span>
      </div>
      <div className="flex flex-wrap gap-6">
        {figures.map(([n, label]) => (
          <div
            key={label}
            className="min-w-[120px] flex-1 border-0 border-t border-solid border-gray-900 pt-2"
          >
            <div className="font-serif text-2xl">{n}</div>
            <div className="text-sm text-typography-700">{label}</div>
          </div>
        ))}
      </div>
      <section className="flex flex-col gap-1">
        <h3 className="m-0 text-base font-semibold">{r.written}</h3>
        {written.length ? (
          <DraftRows drafts={written} />
        ) : (
          <p className="m-0 text-sm text-typography-700">{r.noneWritten}</p>
        )}
      </section>
      {waiting.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-base font-semibold">{hubAgentCopy.draft.states.waiting}</h3>
          <DraftRows drafts={waiting} />
        </section>
      )}
      {notWritten.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-base font-semibold">{r.notWritten}</h3>
          <ul className="m-0 list-none border-0 border-t border-solid border-border-light p-0">
            {notWritten.map((d, i) => (
              <li
                key={`${d.title}-${i}`}
                data-testid="hub-agent-run-dropped"
                className="flex flex-wrap gap-x-4 border-0 border-b border-solid border-border-light py-2 text-sm"
              >
                <span className="min-w-0 flex-[1_1_200px]">{d.title}</span>
                <span className="min-w-0 flex-[2_1_320px] text-typography-700">{d.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {watching.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-base font-semibold">{r.watching}</h3>
          {watching.map((w, i) => (
            <p key={i} className="m-0 text-sm text-typography-900">
              {[w.summary, w.missing].filter(Boolean).join(" · ")}
            </p>
          ))}
        </section>
      )}
    </div>
  );
};
