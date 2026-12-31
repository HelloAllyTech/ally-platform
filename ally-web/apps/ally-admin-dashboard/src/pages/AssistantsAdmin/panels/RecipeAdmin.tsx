import React, { useState } from "react";

import { Button, Dropdown, Field, Input } from "@ally-ui-mono/design-system";
import {
  type SafetyCheckView,
  type SafetyJobView,
  useApplySafetyCheckMutation,
  useGetSafetyCheckQuery,
  useGetSafetyModelsQuery,
  useConvertRehearsedMutation,
  usePlanRehearsalMutation,
  useResetSafetyModelMutation,
  useRollbackRecipeMutation,
  useRunRehearsalMutation,
  useStartSafetyCheckMutation,
} from "@api";
import type { RehearsalPlan, RehearsalReport } from "@api";
import { countMoved, useConfirmBulk } from "@components/confirm-dialog";

import { fill } from "../../AssistantHome/copy";
import { MESH3_COPY } from "../../AssistantHome/copy/mesh3";
import { moneyMicros, plural } from "../../Credits/format";

const G = MESH3_COPY.guard;
const R = MESH3_COPY.rehearsal;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** The server's own words for a refusal, by its code, else its message. */
const refusal = (error: unknown): string => {
  const data = (error as { data?: { errorCode?: string; message?: unknown } })?.data;
  if (data?.errorCode && G.errors[data.errorCode]) return G.errors[data.errorCode];
  return typeof data?.message === "string" ? data.message : G.error;
};

/**
 * MESH3: Assistants admin → Models & routing → Safety models. One bot at a time: its crisis check
 * and reply check models, and the guarded path to change one (decision 1, 16 Dec): the warning,
 * the typed phrase, the crisis tests in every language the bot uses, and "Put it live" only after
 * a pass. Ally staff only (the section's gate and the server's).
 */
export const SafetyModelsPanel: React.FC = () => {
  const [raw, setRaw] = useState("");
  const botId = raw.match(UUID)?.[0] ?? null;
  return (
    <section data-testid="safety-models-panel">
      <p className="aa__lede">{G.staffLede}</p>
      <Input
        aria-label="Good Bot link or id"
        placeholder="Good Bot link or id"
        value={raw}
        onChange={e => setRaw(e.target.value)}
        data-testid="safety-models-bot"
      />
      {botId && <SafetyModelsFor botId={botId} />}
    </section>
  );
};

const SafetyModelsFor: React.FC<{ botId: string }> = ({ botId }) => {
  const { data, isError } = useGetSafetyModelsQuery(botId);
  const [checkId, setCheckId] = useState<string | null>(null);
  if (isError) return <p className="ally-error-gap ds-type-caption text-ds-danger">{G.error}</p>;
  if (!data) return null;
  const live = data.checks.find(c => c.id === checkId) ?? null;
  return (
    <div>
      {data.jobs.map(job => (
        <SafetyJob
          key={job.job}
          botId={botId}
          job={job}
          models={data.models}
          languages={data.languages}
          botName={data.name}
          onStarted={setCheckId}
        />
      ))}
      {checkId && <CheckProgress botId={botId} checkId={checkId} initial={live} />}
      {data.checks.length > 0 && (
        <>
          <h4>{G.history}</h4>
          <ul data-testid="safety-models-history">
            {data.checks.map(c => (
              <li key={c.id}>
                {c.label}: {c.modelTo} · {c.status}
                {c.appliedAt
                  ? ` · ${fill(G.applied, { date: c.appliedAt.slice(0, 10), person: "" })}`
                  : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

const SafetyJob: React.FC<{
  botId: string;
  job: SafetyJobView;
  models: string[];
  languages: string[];
  botName: string;
  onStarted: (id: string) => void;
}> = ({ botId, job, models, languages, botName, onStarted }) => {
  const [model, setModel] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [start, { isLoading }] = useStartSafetyCheckMutation();
  const [reset] = useResetSafetyModelMutation();
  const current = job.model ?? job.allyModel ?? "";
  const label = job.label;
  const changing = model && model !== current;

  const run = async () => {
    setError(null);
    try {
      const check = await start({ id: botId, job: job.job, model, confirmation: typed }).unwrap();
      onStarted(check.id);
    } catch (e) {
      setError(refusal(e));
    }
  };

  return (
    <div className="ally-field" data-testid={`safety-job-${job.job}`}>
      <p className="ally-field__label ds-type-label">
        {label}: {current || "—"}
      </p>
      <Field label={G.pick}>
        <Dropdown
          value={model}
          options={models.map(m => ({ value: m, label: m }))}
          onValueChange={setModel}
          disabled={job.reason !== null}
        />
      </Field>
      {job.reason && (
        // MESH3-FX D (M3-5): the server's reason, never a silent grey picker.
        <p
          className="ally-field__hint ds-type-body-compact"
          data-testid={`safety-job-${job.job}-reason`}
        >
          {job.reason === "not_overridable"
            ? G.notOverridable
            : job.reason === "router_off"
              ? G.staffRouterOff
              : MESH3_COPY.part.pickReason[job.reason]}
        </p>
      )}
      {changing && (
        <div role="alert" data-testid={`safety-job-${job.job}-warning`}>
          <p className="ally-field__label ds-type-label">
            {fill(G.warningTitle, { bot: botName })}
          </p>
          <p className="ds-type-body text-ds-ink-2">
            {fill(G.warningBody, {
              model,
              job: label.toLowerCase(),
              current: current || "—",
              languages: languages.join(", "),
            })}
          </p>
          <label className="ally-field__label ds-type-label" htmlFor={`confirm-${job.job}`}>
            {G.confirmLabel}
          </label>
          <Input
            id={`confirm-${job.job}`}
            value={typed}
            onChange={e => setTyped(e.target.value)}
            data-testid={`safety-job-${job.job}-confirm`}
          />
          <Button
            variant="danger"
            onClick={run}
            disabled={isLoading || typed.trim().toLowerCase() !== G.confirmPhrase}
            data-testid={`safety-job-${job.job}-run`}
          >
            {G.run}
          </Button>
        </div>
      )}
      {job.model && (
        <Button variant="secondary" onClick={() => void reset({ id: botId, job: job.job })}>
          {G.reset}
        </Button>
      )}
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

const CheckProgress: React.FC<{
  botId: string;
  checkId: string;
  initial: SafetyCheckView | null;
}> = ({ botId, checkId, initial }) => {
  const { data } = useGetSafetyCheckQuery({ id: botId, checkId }, { pollingInterval: 5_000 });
  const [apply, { isLoading }] = useApplySafetyCheckMutation();
  const [error, setError] = useState<string | null>(null);
  const check = data ?? initial;
  if (!check) return null;
  const failed = check.results.filter(r => r.status !== "pass").map(r => r.language);
  return (
    <div role="status" data-testid="safety-check" data-status={check.status}>
      {check.status === "running" && (
        <p>
          {fill(G.running, {
            language: check.languages[check.results.length] ?? "",
            done: check.results.length,
            total: check.languages.length,
          })}
        </p>
      )}
      {check.status === "passed" && !check.appliedAt && (
        <>
          <p>{G.passed}</p>
          <Button
            variant="primary"
            disabled={isLoading}
            onClick={async () => {
              setError(null);
              try {
                await apply({ id: botId, checkId }).unwrap();
              } catch (e) {
                setError(refusal(e));
              }
            }}
            data-testid="safety-check-apply"
          >
            {G.apply}
          </Button>
        </>
      )}
      {check.status === "failed" && <p>{fill(G.failed, { languages: failed.join(", ") })}</p>}
      {check.status === "error" && <p>{G.error}</p>}
      {error && <p className="ally-error-gap ds-type-caption text-ds-danger">{error}</p>}
    </div>
  );
};

/**
 * MESH3: Assistants admin → Models & routing → Dress rehearsal. The plan and its cost first; then
 * the report: matched, held back with the reason, and the 10 biggest reply differences on top.
 */
export const RehearsalPanel: React.FC = () => {
  const [ids, setIds] = useState("");
  const [plan, setPlan] = useState<RehearsalPlan | null>(null);
  const [report, setReport] = useState<RehearsalReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planRun, planning] = usePlanRehearsalMutation();
  const [run, running] = useRunRehearsalMutation();
  const [convertRun, converting] = useConvertRehearsedMutation();
  const [rollback] = useRollbackRecipeMutation();
  const { confirmBulk, dialog } = useConfirmBulk();
  const [converted, setConverted] = useState<string | null>(null);
  const chatbotIds = ids.match(new RegExp(UUID.source, "gi")) ?? undefined;

  /** Runs the rehearsal: read-only, it never converts (FX17 A). */
  const go = async () => {
    setError(null);
    setConverted(null);
    try {
      setReport(await run({ chatbotIds }).unwrap());
    } catch (e) {
      setError(refusal(e));
    }
  };

  /** FX17 A: convert the bots this finished run matched, after the count is confirmed. */
  const convert = async () => {
    if (!report) return;
    const bots = report.convertible;
    const ok = await confirmBulk({
      title: R.convertTitle,
      what: R.convertWhat,
      count: bots.length,
      confirmLabel: plural(bots.length, R.convert),
    });
    if (!ok) return;
    setError(null);
    try {
      const done = await convertRun({
        runId: report.runId,
        chatbotIds: bots,
        confirm: bots.length,
      }).unwrap();
      setReport(done.report);
      setConverted(fill(R.convertDone, { n: done.converted, skipped: done.skipped.length }));
    } catch (e) {
      setError(countMoved(e) ? R.convertMoved : refusal(e));
    }
  };

  return (
    <section data-testid="rehearsal-panel">
      <p className="aa__lede">{R.intro}</p>
      <Input
        aria-label="Good Bot ids (empty: every bot)"
        placeholder="Good Bot ids (empty: every bot)"
        value={ids}
        onChange={e => setIds(e.target.value)}
        data-testid="rehearsal-ids"
      />
      <Button
        variant="secondary"
        disabled={planning.isLoading}
        onClick={async () => setPlan(await planRun({ chatbotIds }).unwrap())}
        data-testid="rehearsal-plan"
      >
        {R.planButton}
      </Button>
      {plan && (
        <div data-testid="rehearsal-plan-result">
          <p>
            {fill(R.plan, {
              bots: plural(plan.bots, R.count.bots),
              messages: plural(plan.messages, R.count.messages),
              crisis: plural(plan.cases, R.count.crisis),
              amount: plan.costMicros === null ? "—" : moneyMicros(plan.costMicros),
            })}
          </p>
          <Button
            variant="primary"
            disabled={running.isLoading}
            onClick={() => void go()}
            data-testid="rehearsal-run"
          >
            {R.run}
          </Button>
        </div>
      )}
      {error && <p className="ally-error-gap ds-type-caption text-ds-danger">{error}</p>}
      {dialog}
      {report && (
        <div data-testid="rehearsal-report">
          {/* MESH3-FX E: what the run did, from its record. */}
          <p data-testid="rehearsal-crisis">{fill(R.crisisTests, report.crisisTests)}</p>
          <p data-testid="rehearsal-replies">
            {fill(R.replies, {
              compared: report.replies.compared,
              skipped: report.replies.skipped,
            })}
            {Object.keys(report.replies.reasons).length > 0 &&
              ` (${Object.entries(report.replies.reasons)
                .map(([why, n]) => `${why}: ${n}`)
                .join(", ")})`}
          </p>
          <p data-testid="rehearsal-cost">
            {report.costMicros === null
              ? R.costUnknown
              : fill(R.cost, { amount: moneyMicros(report.costMicros) })}
          </p>
          <h4>{R.biggest}</h4>
          <p className="ally-field__hint ds-type-body-compact">{R.biggestHint}</p>
          <ol data-testid="rehearsal-biggest">
            {report.biggest.map(d => (
              <li key={`${d.chatbotId}:${d.messageId}`}>
                {d.chatbotId} · {R.verdict[d.verdict ?? "none"] ?? d.verdict} ·{" "}
                {Math.round(d.distance * 100)}%{d.reason ? ` · ${d.reason}` : ""}
              </li>
            ))}
          </ol>
          <p>
            {fill(R.matched, { n: report.matched })} · {fill(R.held, { n: report.held.length })}
          </p>
          {report.convertible.length > 0 && (
            <Button
              variant="secondary"
              disabled={converting.isLoading}
              onClick={() => void convert()}
              data-testid="rehearsal-convert"
            >
              {plural(report.convertible.length, R.convert)}
            </Button>
          )}
          {converted && <p data-testid="rehearsal-converted">{converted}</p>}
          <ul data-testid="rehearsal-held">
            {report.held.map(h => (
              <li key={h.chatbotId}>
                {h.chatbotId}: {h.reasons.join("; ")}{" "}
                <Button variant="ghost" onClick={() => void rollback(h.chatbotId)}>
                  {R.rollback}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
