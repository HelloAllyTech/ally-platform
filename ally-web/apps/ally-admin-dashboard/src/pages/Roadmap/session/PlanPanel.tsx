import React, { useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { Tooltip } from "@ally-ui-mono/ui-shared";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import {
  InlineLoading,
  Tag,
  TextArea,
  TextInput,
} from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import {
  RoadmapPlanCheck,
  RoadmapPlanFinding,
  RoadmapPlanState,
  RoadmapSuccessMeasure,
  useGetRoadmapPlanStateQuery,
  useRaiseRoadmapCeilingMutation,
  useResolveRoadmapFindingMutation,
  useRunRoadmapItemChecksMutation,
  useSetRoadmapSuccessMeasureMutation,
} from "../../../api/roadmapPlanning";
import { errorMessage } from "../drafts/draftUtils";
import { usd } from "../utils/copy";

/** How often the panel re-reads while a review runs or the agent is on a turn. */
export const PLAN_STATE_POLL_MS = 4000;
/** The server's minimum for a high-severity finding's reason (ally-be HIGH_REASON_MIN). */
const HIGH_REASON_MIN = 20;
/** The server's minimum for changing a frozen measure (ally-be MEASURE_CHANGE_REASON_MIN). */
const MEASURE_REASON_MIN = 10;

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="inline-flex cursor-pointer items-center" aria-label={label}>
      <TooltipIcon />
    </button>
  </Tooltip>
);

/**
 * The plan state, polled while something is moving (a review running, the agent on a turn) and
 * read once otherwise. Shared by the panel and the composer's status line.
 */
export const usePlanState = (item: Pick<RoadmapItemDetail, "code" | "sessionId">) => {
  const [poll, setPoll] = useState(0);
  const query = useGetRoadmapPlanStateQuery(item.code, {
    skip: !item.sessionId,
    pollingInterval: poll,
  });
  const moving = !!query.data && (query.data.checksRunning || query.data.agentWorking);
  useEffect(() => {
    setPoll(moving ? PLAN_STATE_POLL_MS : 0);
  }, [moving]);
  return query;
};

/**
 * US-25: after Run reviews, waits for every review to finish and then says what really happened:
 * "finished" only when none failed.
 */
export const reviewOutcome = (
  checks: Pick<RoadmapPlanCheck, "status">[],
): { done: boolean; failed: number } => ({
  done: !checks.some(c => c.status === "running"),
  failed: checks.filter(c => c.status === "failed").length,
});

const FindingRow: React.FC<{
  code: string;
  kind: string;
  finding: RoadmapPlanFinding;
  canResolve: boolean;
}> = ({ code, kind, finding, canResolve }) => {
  const copy = en.roadmapV2.planPanel;
  const [mode, setMode] = useState<"fixed" | "dismissed" | null>(null);
  const [reason, setReason] = useState("");
  const [resolve, { isLoading }] = useResolveRoadmapFindingMutation();
  const trimmed = reason.trim();
  const min = finding.severity === "high" ? HIGH_REASON_MIN : 1;
  const save = async () => {
    if (!mode) return;
    try {
      await resolve({
        code,
        kind,
        findingId: finding.id,
        resolution: mode,
        reason: trimmed,
      }).unwrap();
      setMode(null);
      setReason("");
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.resolveFailed);
    }
  };
  return (
    <li className="flex flex-col gap-1 border-t border-border-light py-2 first:border-t-0">
      <div className="flex items-start gap-2">
        <Tag
          type={
            finding.severity === "high"
              ? "red"
              : finding.severity === "medium"
                ? "warm-gray"
                : "gray"
          }
          size="sm"
          className="!m-0 shrink-0"
        >
          {copy.severity[finding.severity] ?? finding.severity}
        </Tag>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-sm font-medium text-typography-primary">{finding.title}</p>
          {finding.detail && (
            <p className="m-0 text-xs text-typography-secondary">{finding.detail}</p>
          )}
          {finding.resolution && (
            <p className="m-0 text-xs text-typography-secondary">
              {finding.resolution.kind === "dismissed"
                ? copy.dismissedBy(finding.resolution.reason)
                : copy.fixedBy(finding.resolution.reason)}
            </p>
          )}
        </div>
        {canResolve && !finding.resolution && !mode && (
          <div className="flex shrink-0 gap-1">
            <Button kind="tertiary" size="sm" onClick={() => setMode("fixed")}>
              {copy.fix}
            </Button>
            <Button kind="ghost" size="sm" onClick={() => setMode("dismissed")}>
              {copy.dismiss}
            </Button>
          </div>
        )}
      </div>
      {mode && (
        <div className="flex flex-col gap-1">
          <TextArea
            id={`finding-${finding.id}`}
            labelText={mode === "dismissed" ? copy.reasonDismiss : copy.reasonFix}
            rows={2}
            value={reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setReason(e.target.value.slice(0, 2000))
            }
          />
          {finding.severity === "high" && trimmed.length > 0 && trimmed.length < min && (
            <p className="m-0 text-xs text-typography-secondary">{copy.reasonHigh}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button kind="ghost" size="sm" onClick={() => setMode(null)}>
              {copy.cancel}
            </Button>
            <Button
              kind="primary"
              size="sm"
              disabled={isLoading || trimmed.length < min}
              onClick={() => void save()}
            >
              {copy.save}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};

/** US-22 / US-25: each review, its status or error, its findings, and Run reviews. */
export const PlanChecksPanel: React.FC<{ code: string; state: RoadmapPlanState }> = ({
  code,
  state,
}) => {
  const copy = en.roadmapV2.planPanel;
  const gateCopy = en.roadmapV2.planGate;
  const [run, { isLoading }] = useRunRoadmapItemChecksMutation();
  const watching = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!watching.current) return;
    const outcome = reviewOutcome(state.checks);
    if (!outcome.done) return;
    watching.current = false;
    if (outcome.failed) toast.error(gateCopy.reviewsFailed(outcome.failed));
    else toast.success(gateCopy.reviewsDone);
  }, [state.checks, gateCopy]);

  const start = async () => {
    try {
      const out = await run({ code }).unwrap();
      if (!out.started.length) {
        // Nothing ran: say why, in the panel (a toast alone is easy to miss) and as a toast.
        const why = out.checks.length === 0 ? gateCopy.reviewsNoneApply : gateCopy.reviewsNothing;
        setNotice(why);
        toast.message(why);
        return;
      }
      setNotice(null);
      watching.current = true;
      toast.message(gateCopy.runChecksStarted);
    } catch (error) {
      toast.error(errorMessage(error) ?? gateCopy.runChecksFailed);
    }
  };

  return (
    <section
      aria-label={copy.checksTitle}
      className="flex flex-col gap-2"
      data-testid="plan-checks"
    >
      <div className="flex items-center gap-2">
        <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-secondary">
          {copy.checksTitle}
        </h4>
        <Help label={copy.checksHelp} />
        {state.can.runChecks && (
          <Button
            kind="tertiary"
            size="sm"
            className="ml-auto"
            disabled={isLoading || state.checksRunning}
            onClick={() => void start()}
          >
            {state.checksRunning ? copy.running : copy.runChecks}
          </Button>
        )}
      </div>
      {notice && (
        <p className="m-0 text-sm text-typography-secondary" role="status">
          {notice}
        </p>
      )}
      {state.checks.length === 0 && (
        <p className="m-0 text-sm text-typography-secondary">{copy.checksNone}</p>
      )}
      {state.checks.map(check => (
        <div key={check.kind} className="rounded border border-border-light p-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-typography-primary">{check.label}</span>
            {check.status === "running" ? (
              <InlineLoading className="!min-h-0 !w-auto" description={copy.status.running} />
            ) : (
              <Tag
                type={
                  check.status === "failed"
                    ? "red"
                    : check.status === "resolved"
                      ? "green"
                      : "warm-gray"
                }
                size="sm"
                className="!m-0"
              >
                {copy.status[check.status] ?? check.status}
              </Tag>
            )}
            <span className="text-xs text-typography-secondary">
              {check.mode === "shadow" ? copy.advisory : check.blocking ? copy.blocking : null}
            </span>
          </div>
          {check.error && (
            <p className="m-0 mt-1 text-xs text-support-error" role="alert">
              {check.error}
            </p>
          )}
          {check.findings.length > 0 && (
            <ul className="m-0 mt-1 list-none p-0">
              {check.findings.map(f => (
                <FindingRow
                  key={f.id}
                  code={code}
                  kind={check.kind}
                  finding={f}
                  canResolve={state.can.resolveFindings}
                />
              ))}
            </ul>
          )}
        </div>
      ))}
      {state.spend && state.spend.reviewersUsd > 0 && (
        <p className="m-0 text-xs tabular-nums text-typography-secondary">
          {copy.reviewersSpend(usd(state.spend.reviewersUsd))}
        </p>
      )}
    </section>
  );
};

/** The editor's text form of a measure. */
interface MeasureForm {
  metric: string;
  baseline: string;
  target: string;
  guardrails: string;
  methodKind: "manual" | "analytics_question";
  methodSpec: string;
  reviewDays: string;
}

export const measureToForm = (m: RoadmapSuccessMeasure | null): MeasureForm => ({
  metric: m?.metric ?? "",
  baseline: m?.baseline ?? "",
  target: m?.target ?? "",
  guardrails: (m?.guardrails ?? []).join("\n"),
  methodKind: m?.method?.kind ?? "manual",
  methodSpec: m?.method?.spec ?? "",
  reviewDays: (m?.reviewAfterDays ?? []).join(", "),
});

export const formToMeasure = (f: MeasureForm): RoadmapSuccessMeasure => ({
  metric: f.metric.trim(),
  baseline: f.baseline.trim() || null,
  target: f.target.trim(),
  guardrails: f.guardrails
    .split("\n")
    .map(g => g.trim())
    .filter(Boolean),
  method: { kind: f.methodKind, spec: f.methodSpec.trim() },
  reviewAfterDays: f.reviewDays
    .split(/[,\s]+/)
    .map(d => Math.round(Number(d)))
    .filter(d => Number.isFinite(d) && d > 0),
});

/** US-23: the success measure's own section, six parts, editable after freezing with a reason. */
export const SuccessMeasureEditor: React.FC<{ code: string; state: RoadmapPlanState }> = ({
  code,
  state,
}) => {
  const copy = en.roadmapV2.planPanel;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<MeasureForm>(() => measureToForm(state.successMeasure));
  const [reason, setReason] = useState("");
  const [save, { isLoading }] = useSetRoadmapSuccessMeasureMutation();
  const m = state.successMeasure;
  const set = <K extends keyof MeasureForm>(key: K, value: MeasureForm[K]) =>
    setForm(prev => ({ ...prev, [key]: value }));
  const needsReason = state.measureFrozen;
  const reasonOk = !needsReason || reason.trim().length >= MEASURE_REASON_MIN;
  const filled = !!form.metric.trim() && !!form.target.trim();

  const submit = async () => {
    try {
      await save({
        code,
        measure: formToMeasure(form),
        reason: needsReason ? reason.trim() : undefined,
      }).unwrap();
      toast.success(copy.measureSaved);
      setEditing(false);
      setReason("");
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.measureFailed);
    }
  };

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex gap-2 text-sm">
      <dt className="w-36 shrink-0 text-typography-secondary">{label}</dt>
      <dd className="m-0 text-typography-primary">{value || copy.none}</dd>
    </div>
  );

  return (
    <section
      aria-label={copy.measureTitle}
      className="flex flex-col gap-2"
      data-testid="success-measure"
    >
      <div className="flex items-center gap-2">
        <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-secondary">
          {copy.measureTitle}
        </h4>
        <Help label={copy.measureHelp} />
        {state.can.editMeasure && !editing && (
          <Button
            kind="tertiary"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setForm(measureToForm(state.successMeasure));
              setEditing(true);
            }}
          >
            {copy.edit}
          </Button>
        )}
      </div>
      {state.measureFrozen && (
        <p className="m-0 text-xs text-typography-secondary">{copy.measureFrozen}</p>
      )}
      {!editing &&
        (m ? (
          <dl className="m-0 flex flex-col gap-1">
            {row(copy.metric, m.metric)}
            {row(copy.baseline, m.baseline)}
            {row(copy.target, m.target)}
            {row(copy.guardrails, m.guardrails.join(", "))}
            {row(
              copy.method,
              m.method?.spec ? `${copy.methodKinds[m.method.kind] ?? ""}: ${m.method.spec}` : "",
            )}
            {row(copy.reviewDays, m.reviewAfterDays.join(", "))}
          </dl>
        ) : (
          <p className="m-0 text-sm text-typography-secondary">{copy.measureNone}</p>
        ))}
      {editing && (
        <div className="flex flex-col gap-2">
          <TextInput
            id={`measure-metric-${code}`}
            labelText={copy.metric}
            value={form.metric}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("metric", e.target.value)}
          />
          <TextInput
            id={`measure-baseline-${code}`}
            labelText={copy.baseline}
            helperText={copy.baselineHint}
            value={form.baseline}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("baseline", e.target.value)}
          />
          <TextInput
            id={`measure-target-${code}`}
            labelText={copy.target}
            value={form.target}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("target", e.target.value)}
          />
          <TextArea
            id={`measure-guardrails-${code}`}
            labelText={copy.guardrails}
            helperText={copy.guardrailsHint}
            rows={2}
            value={form.guardrails}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              set("guardrails", e.target.value)
            }
          />
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="text-xs text-typography-secondary">{copy.method}</legend>
            <div className="flex gap-3 text-sm">
              {(["manual", "analytics_question"] as const).map(kind => (
                <label
                  key={kind}
                  htmlFor={`measure-method-${code}-${kind}`}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    id={`measure-method-${code}-${kind}`}
                    type="radio"
                    name={`measure-method-${code}`}
                    value={kind}
                    aria-label={copy.methodKinds[kind]}
                    checked={form.methodKind === kind}
                    onChange={() => set("methodKind", kind)}
                  />
                  {copy.methodKinds[kind]}
                </label>
              ))}
            </div>
            <TextInput
              id={`measure-method-${code}`}
              labelText={copy.method}
              hideLabel
              value={form.methodSpec}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                set("methodSpec", e.target.value)
              }
            />
          </fieldset>
          <TextInput
            id={`measure-days-${code}`}
            labelText={copy.reviewDays}
            helperText={copy.reviewDaysHint}
            value={form.reviewDays}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("reviewDays", e.target.value)}
          />
          {needsReason && (
            <TextArea
              id={`measure-reason-${code}`}
              labelText={copy.changeReason}
              rows={2}
              value={reason}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setReason(e.target.value.slice(0, 500))
              }
            />
          )}
          <div className="flex justify-end gap-2">
            <Button kind="ghost" size="sm" onClick={() => setEditing(false)}>
              {copy.cancel}
            </Button>
            <Button
              kind="primary"
              size="sm"
              disabled={isLoading || !filled || !reasonOk}
              onClick={() => void submit()}
            >
              {copy.save}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
};

/** One readiness answer for the plan: each missing part, who clears it and where. */
export const PlanReadinessList: React.FC<{ state: RoadmapPlanState }> = ({ state }) => {
  const copy = en.roadmapV2.planPanel;
  if (!state.readiness) return null;
  return (
    <section aria-label={copy.readinessTitle} className="flex flex-col gap-1">
      <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-secondary">
        {copy.readinessTitle} · {state.readiness.summary}
      </h4>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="plan-readiness">
        {state.readiness.items.map(i => (
          <li key={i.id} className="flex gap-2 text-sm">
            <span aria-hidden="true">{i.met ? "✓" : "○"}</span>
            <span className={i.met ? "text-typography-secondary" : "text-typography-primary"}>
              {i.label}
            </span>
            {!i.met && (
              <span
                className="ml-auto shrink-0 text-xs text-typography-secondary"
                title={i.fix ?? undefined}
              >
                {copy.who[i.who] ?? i.who}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

/**
 * The plan panel on the idea page (US-22, US-23): readiness, reviews and the success measure.
 * Absent until the idea has a plan.
 */
export const PlanPanel: React.FC<{ item: Pick<RoadmapItemDetail, "code" | "sessionId"> }> = ({
  item,
}) => {
  const { data } = usePlanState(item);
  if (!item.sessionId || !data) return null;
  return (
    <div
      className="flex flex-col gap-4 rounded border border-border-light p-3"
      data-testid="plan-panel"
    >
      <PlanReadinessList state={data} />
      <SuccessMeasureEditor code={item.code} state={data} />
      <PlanChecksPanel code={item.code} state={data} />
    </div>
  );
};

/**
 * US-24: under the planner's box. "Working" while the agent holds its turn lock; when the idea
 * is at its ceiling, says so, and an Owner (can.raiseCeiling) raises it here.
 */
export const PlanAgentStatus: React.FC<{ item: Pick<RoadmapItemDetail, "code" | "sessionId"> }> = ({
  item,
}) => {
  const copy = en.roadmapV2.planPanel;
  const { data } = usePlanState(item);
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState("");
  const [raise, { isLoading }] = useRaiseRoadmapCeilingMutation();
  if (!data) return null;
  const spend = data.spend;
  const value = Number(amount);
  const valid = Number.isFinite(value) && !!spend && value > spend.spentUsd;
  return (
    <div className="flex flex-col gap-1" data-testid="plan-agent-status">
      {data.agentWorking && (
        <div role="status">
          <InlineLoading className="!min-h-0 !w-auto" description={copy.agentWorking} />
        </div>
      )}
      {spend?.exceeded && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs text-typography-secondary"
          role="status"
        >
          <span>{copy.ceilingReached(usd(spend.spentUsd), usd(spend.ceilingUsd))}</span>
          {data.can.raiseCeiling && !raising && (
            <span className="inline-flex items-center gap-1">
              <Button kind="tertiary" size="sm" onClick={() => setRaising(true)}>
                {copy.raiseCeiling}
              </Button>
              <Help label={copy.raiseCeilingHelp} />
            </span>
          )}
        </div>
      )}
      {raising && spend && (
        <div className="flex items-end gap-2">
          <TextInput
            id={`raise-ceiling-${item.code}`}
            labelText={copy.raiseCeilingLabel}
            type="number"
            value={amount}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAmount(e.target.value)}
          />
          <Button
            kind="primary"
            size="sm"
            disabled={isLoading || !valid}
            onClick={async () => {
              try {
                await raise({
                  code: item.code,
                  ceilingUsd: Math.round(value * 100) / 100,
                }).unwrap();
                toast.success(copy.ceilingRaised);
                setRaising(false);
                setAmount("");
              } catch (error) {
                toast.error(errorMessage(error) ?? copy.ceilingFailed);
              }
            }}
          >
            {copy.save}
          </Button>
          <Button kind="ghost" size="sm" onClick={() => setRaising(false)}>
            {copy.cancel}
          </Button>
        </div>
      )}
    </div>
  );
};
