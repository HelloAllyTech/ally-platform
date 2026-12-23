import React, { useEffect, useState } from "react";

import { Link, useParams } from "react-router-dom";

import { hubErrorMessage, type HubSettings } from "@api/productHub";
import {
  type HubAgentRun,
  type HubAgentSettings as Values,
  type HubAgentSource,
  useGetHubAgentRunQuery,
  useGetHubAgentRunsQuery,
  useRunHubAgentNowMutation,
  useUpdateHubAgentSettingsMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy } from "../copy";
import { Button } from "../HubButton";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { Checkbox, InlineLoading } from "../HubControls";

const c = hubAgentCopy.settings;
const r = hubAgentCopy.run;
const input =
  "min-h-10 border-0 border-b border-solid border-border-medium bg-background-secondary px-3 text-sm";

const SOURCES: HubAgentSource[] = [
  "notes",
  "pm_agent",
  "bug_hunter",
  "ux_signals",
  "issue_reports",
  "web",
  "roadmap_ideas",
  "strategy_questions",
  "shipped",
  "draft_answers",
  "hub_questions",
  "quality_judges",
  "org_usage",
  "analytics",
  "codebase",
];
const NUMBERS: { key: keyof Values; label: string; step?: number; hint?: string }[] = [
  { key: "maxDrafts", label: c.maxDrafts },
  { key: "queueMax", label: c.queueMax },
  { key: "monthlyUsd", label: c.monthlyUsd, step: 1 },
  { key: "evidenceMinSignals", label: c.evidence },
  { key: "evidenceMinPersonNotes", label: c.personNotes },
  { key: "explorationOneIn", label: c.exploration, hint: c.explorationNone },
  { key: "questionDays", label: c.questionDays },
];

const usd = (n: number | null | undefined) => (n ?? 0).toFixed(2);
const when = (at: string | null) =>
  at
    ? new Date(at).toLocaleString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      })
    : "";

/** A run's result in a line: drafts written, or why it stopped. */
export const runResult = (run: HubAgentRun, written: number): string =>
  run.status === "running"
    ? r.status.running
    : run.status === "finished" && written > 0
      ? r.result(written)
      : (r.stopReasons[run.stopReason ?? ""] ?? r.status[run.status] ?? run.status);

/** A dropped draft's reason in plain words: the Hub's own checks are translated; the agent's kept. */
const droppedReason = (d: { reason: string; by: "agent" | "gate" }): string => {
  if (d.by === "agent") return d.reason;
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

/**
 * Chunk 13g (canvas "Settings › Hub agent, with Run now and runs"): the Hub agent's switch and
 * limits, what it reads, Run now, and its runs. Off by default; only people who edit Hub Settings
 * reach this tab (ally-be refuses the runs to anyone else).
 */
export const HubAgentSettings: React.FC<{ settings: HubSettings }> = ({ settings }) => {
  const saved = settings.hubAgent;
  const [values, setValues] = useState<Values | null>(saved ?? null);
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [save, saving] = useUpdateHubAgentSettingsMutation();
  useEffect(() => setValues(saved ?? null), [saved]);
  if (!values) return null; // An older ally-be: nothing to show.
  const set = <K extends keyof Values>(k: K, v: Values[K]) =>
    setValues(prev => (prev ? { ...prev, [k]: v } : prev));
  // What a save sends: every setting, never the derived per-run cap.
  const editable = (v: Values | undefined): Partial<Values> => {
    const out: Partial<Values> = { ...v };
    delete out.runCapUsd;
    return out;
  };
  const body = editable(values);
  const changed = JSON.stringify(body) !== JSON.stringify(editable(saved));
  const go = async (next: Partial<Values>) => {
    try {
      await save(next).unwrap();
      setNotice({ kind: "success", text: c.saved });
    } catch (e) {
      setNotice({ kind: "error", text: hubErrorMessage(e, c.failed) });
    }
  };
  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-6" data-testid="hub-agent-settings">
      <section className="flex min-w-0 flex-[1_1_440px] flex-col gap-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
            <h2 className="m-0 font-serif text-xl font-normal">{c.title}</h2>
            <p className="m-0 max-w-[640px] text-sm text-typography-700">{c.intro}</p>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              data-testid="hub-agent-enabled"
              checked={values.enabled}
              disabled={saving.isLoading}
              onChange={e => {
                set("enabled", e.target.checked);
                void go({ enabled: e.target.checked });
              }}
              className="h-5 w-5"
            />
            {values.enabled ? c.on : c.off}
          </label>
        </div>
        {!values.enabled && (
          <p className="m-0 bg-background-secondary px-4 py-3 text-sm" data-testid="hub-agent-off">
            {c.offNote}
          </p>
        )}
        {notice && (
          <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-notice" />
        )}
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-xs text-typography-700">
            {c.day}
            <select
              value={values.weekday}
              onChange={e => set("weekday", Number(e.target.value))}
              className={`${input} w-40`}
            >
              {c.days.map((day, i) => (
                <option key={day} value={i}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-typography-700">
            {c.hour}
            <select
              value={values.hourIst}
              onChange={e => set("hourIst", Number(e.target.value))}
              className={`${input} w-28`}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {`${String(h).padStart(2, "0")}:00`}
                </option>
              ))}
            </select>
          </label>
        </div>
        {values.dailyNotes !== undefined && (
          <div className="flex flex-col gap-1">
            <Checkbox
              id="hub-agent-dailyNotes"
              labelText={c.dailyNotes}
              checked={values.dailyNotes}
              onChange={(_e: unknown, { checked }: { checked: boolean }) =>
                set("dailyNotes", checked)
              }
            />
            <p className="m-0 max-w-[640px] text-xs text-typography-700">
              {c.dailyNotesNote(usd(values.monthlyUsd / 20))}
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-4">
          {NUMBERS.map(n => (
            <label key={n.key} className="flex w-44 flex-col gap-1 text-xs text-typography-700">
              {n.label}
              <input
                type="number"
                min={0}
                step={n.step ?? 1}
                value={values[n.key] as number}
                onChange={e => set(n.key, Number(e.target.value) as never)}
                className={input}
                data-testid={`hub-agent-${n.key}`}
              />
              {n.hint && <span>{n.hint}</span>}
            </label>
          ))}
        </div>
        <p className="m-0 text-xs text-typography-700">{c.runCap(usd(values.monthlyUsd / 4))}</p>
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="pb-1 text-xs text-typography-700">{c.readsTitle}</legend>
          {SOURCES.map(k => (
            <label key={k} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values.sources[k] ?? true}
                onChange={e => set("sources", { ...values.sources, [k]: e.target.checked })}
              />
              {c.sources[k]}
            </label>
          ))}
        </fieldset>
        {values.candidateCards !== undefined && <CandidateSettings values={values} set={set} />}
        <div>
          <Button
            kind="primary"
            size="sm"
            disabled={!changed || saving.isLoading || splitOff(values)}
            onClick={() => void go(body)}
            data-testid="hub-agent-save"
          >
            {saving.isLoading ? c.saving : c.save}
          </Button>
        </div>
      </section>
      <Runs />
    </div>
  );
};

const splitOff = (v: Values) =>
  v.candidateCards !== undefined &&
  (v.bucketLane ?? 0) + (v.bucketEmerging ?? 0) + (v.bucketWildcard ?? 0) !== 100;

/** Pieces 8-10: candidate cards, the weekly mix, source weights and the strategy questions. */
const CandidateSettings: React.FC<{
  values: Values;
  set: <K extends keyof Values>(k: K, v: Values[K]) => void;
}> = ({ values, set }) => {
  const sum =
    (values.bucketLane ?? 0) + (values.bucketEmerging ?? 0) + (values.bucketWildcard ?? 0);
  const num = (key: keyof Values, label: string, width = "w-44") => (
    <label key={key} className={`flex ${width} flex-col gap-1 text-xs text-typography-700`}>
      {label}
      <input
        type="number"
        min={0}
        value={(values[key] as number | undefined) ?? 0}
        onChange={e => set(key, Number(e.target.value) as never)}
        className={input}
        data-testid={`hub-agent-${key}`}
      />
    </label>
  );
  const moves = Object.entries(values.themeBuckets ?? {});
  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0" data-testid="hub-agent-candidates">
      <legend className="pb-1 text-base font-semibold">{c.cardsTitle}</legend>
      <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={!!values.candidateCards}
          onChange={e => set("candidateCards", e.target.checked)}
          data-testid="hub-agent-candidateCards"
        />
        {c.cards}
      </label>
      <p className="m-0 max-w-[640px] text-xs text-typography-700">{c.cardsNote}</p>
      {values.candidateCards && (
        <>
          <div className="flex flex-wrap gap-4">{num("candidatesPerRun", c.perRun)}</div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-typography-700">{c.split}</span>
            <div className="flex flex-wrap gap-4">
              {num("bucketLane", c.lane, "w-32")}
              {num("bucketEmerging", c.emerging, "w-32")}
              {num("bucketWildcard", c.wildcard, "w-32")}
            </div>
            {sum !== 100 && (
              <span role="alert" className="text-xs text-destructive-600">
                {c.splitSum(sum)}
              </span>
            )}
            <span className="max-w-[640px] text-xs text-typography-700">{c.splitNote}</span>
          </div>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!values.laneHypotheses}
              onChange={e => set("laneHypotheses", e.target.checked)}
            />
            {c.hypotheses}
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-typography-700">{c.weightsTitle}</span>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {/* "Code and docs" never counts when ranking, so it has no weight to set. */}
              {SOURCES.filter(k => k !== "codebase" && (values.sources[k] ?? true)).map(k => (
                <label key={k} className="flex w-56 items-center gap-2 text-xs text-typography-900">
                  <input
                    type="number"
                    min={0}
                    max={3}
                    step={0.25}
                    value={values.sourceWeights?.[k] ?? 1}
                    onChange={e =>
                      set("sourceWeights", { ...values.sourceWeights, [k]: Number(e.target.value) })
                    }
                    className={`${input} w-20`}
                  />
                  <span className="truncate" title={c.sources[k]}>
                    {c.sources[k]}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-typography-700">{c.promoteTitle}</span>
            <div className="flex flex-wrap gap-4">
              {num("promotionAccepts", c.promoteAccepts, "w-56")}
              {num("promotionSources", c.promoteSources, "w-56")}
              {num("strategyAskAgainWeeks", c.askAgain, "w-56")}
              {num("laneSilentWeeks", c.laneSilent, "w-56")}
            </div>
          </div>
          {moves.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">{c.movesTitle}</span>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {moves.map(([theme, to]) => (
                  <li key={theme} className="flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {hubAgentCopy.draft.subject(theme)}
                    </span>
                    <span className="text-xs text-typography-700">{c.moveTo[to] ?? to}</span>
                    <Button
                      kind="ghost"
                      size="sm"
                      onClick={() => {
                        const next = { ...values.themeBuckets };
                        delete next[theme];
                        set("themeBuckets", next);
                      }}
                    >
                      {c.undoMove}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
};

const Runs: React.FC = () => {
  const { data, isLoading } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  const [runNow, starting] = useRunHubAgentNowMutation();
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  return (
    <section className="flex min-w-0 flex-[1_1_440px] flex-col gap-3" data-testid="hub-agent-runs">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="m-0 text-base font-semibold">{c.runs}</h2>
          {data && (
            <span className="text-xs text-typography-700">
              {c.spent(
                usd(data.monthSpentUsd),
                usd(data.monthlyUsd),
                data.openDrafts,
                data.queueMax,
              )}
            </span>
          )}
        </div>
        <Button
          kind="primary"
          size="sm"
          data-testid="hub-agent-run-now"
          disabled={starting.isLoading || !!data?.running}
          onClick={() =>
            void runNow()
              .unwrap()
              .then(run =>
                setNotice(
                  run && run.status !== "running"
                    ? { kind: "info", text: runResult(run, 0) }
                    : { kind: "success", text: c.started },
                ),
              )
              .catch(e => setNotice({ kind: "error", text: hubErrorMessage(e, c.failed) }))
          }
        >
          {starting.isLoading ? c.starting : c.runNow}
        </Button>
      </div>
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-run-notice" />
      )}
      {isLoading ? (
        <InlineLoading description="" />
      ) : !data?.runs.length ? (
        <p className="m-0 text-sm text-typography-700">{c.noRuns}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-typography-700">
                <th className="border-0 border-b border-solid border-border-medium p-2 font-medium">
                  {c.when}
                </th>
                <th className="border-0 border-b border-solid border-border-medium p-2 font-medium">
                  {c.by}
                </th>
                <th className="border-0 border-b border-solid border-border-medium p-2 font-medium">
                  {c.result}
                </th>
                <th className="border-0 border-b border-solid border-border-medium p-2 text-right font-medium">
                  {c.spend}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map(run => (
                <tr key={run.id} data-testid="hub-agent-run-row">
                  <td className="border-0 border-b border-solid border-border-light p-2">
                    <Link to={hubPath.hubAgentRun(run.id)} className="text-primary-500">
                      {when(run.startedAt)}
                    </Link>
                  </td>
                  <td className="border-0 border-b border-solid border-border-light p-2 text-typography-700">
                    {run.trigger === "schedule"
                      ? c.weekly
                      : run.trigger === "new_notes"
                        ? c.newNotes
                        : c.runBy(run.requestedBy?.name ?? "")}
                  </td>
                  <td className="border-0 border-b border-solid border-border-light p-2">
                    {runResult(run, run.written ?? 0)}
                  </td>
                  <td className="border-0 border-b border-solid border-border-light p-2 text-right">
                    {run.spendUsd == null ? "—" : `$${usd(run.spendUsd)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="m-0 text-xs text-typography-700">{c.skippedNote}</p>
    </section>
  );
};

/**
 * Chunk 13g (canvas "A run's report"): what one run read, the drafts it wrote, those it didn't
 * write and why, and what it is watching. Plain words: stop reasons and sources are translated.
 */
export const HubAgentRunPage: React.FC = () => {
  const { id = "" } = useParams();
  const { data: run, isLoading, isError } = useGetHubAgentRunQuery(id, { skip: !id });
  if (isLoading) return <InlineLoading description="" />;
  if (isError || !run) return <p className="m-0 text-sm">{r.notFound}</p>;
  const written = run.drafts.filter(d => d.state !== "dropped");
  const dropped = run.report?.dropped ?? [];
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
        <Link to={hubPath.settings("hub-agent")} className="text-sm text-primary-500">
          {r.back}
        </Link>
        <h2 className="m-0 font-serif text-xl font-normal">
          {r.title(
            run.trigger === "schedule"
              ? r.weeklyRun
              : run.trigger === "new_notes"
                ? r.newNotesRun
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
          <ul className="m-0 list-none border-0 border-t border-solid border-border-light p-0">
            {written.map(d => (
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
                <span className="w-56">
                  {d.code ?? hubAgentCopy.draft.states[d.state] ?? d.state}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-typography-700">{r.noneWritten}</p>
        )}
      </section>
      {dropped.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-base font-semibold">{r.notWritten}</h3>
          <ul className="m-0 list-none border-0 border-t border-solid border-border-light p-0">
            {dropped.map((d, i) => (
              <li
                key={`${d.themeKey}-${i}`}
                data-testid="hub-agent-run-dropped"
                className="flex flex-wrap gap-x-4 border-0 border-b border-solid border-border-light py-2 text-sm"
              >
                <span className="min-w-0 flex-[1_1_200px]">
                  {d.title || hubAgentCopy.draft.subject(d.themeKey)}
                </span>
                <span className="min-w-0 flex-[2_1_320px] text-typography-700">
                  {droppedReason(d)}
                </span>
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
