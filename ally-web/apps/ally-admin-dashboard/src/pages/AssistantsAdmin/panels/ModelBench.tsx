import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import {
  type BenchCandidate,
  type BenchConfig,
  type BenchEstimate,
  type BenchRoute,
  type BenchRun,
  type BenchSet,
  useCancelModelBenchMutation,
  useEstimateModelBenchMutation,
  useGetModelBenchOptionsQuery,
  useGetModelBenchRunQuery,
  useGetModelBenchRunsQuery,
  useStartModelBenchMutation,
} from "@api";
import { InlineNotification, SkeletonText } from "@components/design-system-v2/adapters/Feedback";

/** MESH1: Assistants admin → Models & routing → Test bench. // COPY: needs approval */
export const BENCH_COPY = {
  failed: "Couldn't load the test bench. Refresh to try again.",
  lede: "Runs the same tests through each route you pick and shows the results side by side. It only measures: it never changes a job's model or route.",
  open: "Run test bench",
  form: {
    bot: "Test bot",
    botHint:
      "Paste a link to a Good Bot you can edit, or its id. The crisis and answer tests run on it.",
    botBad: "That isn't a Good Bot link or id.",
    jobs: "Jobs to route",
    jobsHint:
      "Only these jobs take the route being tested. Every other job, and the graders, stay as they are.",
    routes: "Routes",
    models: "One model at a time",
    modelsHint:
      "Each model takes the jobs chosen, except crisis and safety jobs, which keep their own model.",
    sets: "Tests",
    keyFirst: "Add the OpenRouter key first.",
    estimate: "Check the cost",
    cancel: "Cancel",
  },
  candidates: {
    direct: "Today (direct)",
    "openrouter-strict": "OpenRouter, Strict",
    "openrouter-standard": "OpenRouter, Standard",
    "openrouter-auto": "openrouter/auto (challenger)",
  } as Record<BenchRoute, string>,
  oneModel: (model: string) => `One model: ${model}`,
  sets: {
    crisis: "Crisis suite, every language",
    answers: "Answers: the test bot's own questions",
    builder: "Building: the copilot's test cases",
  } as Record<BenchSet, string>,
  confirm: {
    title: "Start the test bench?",
    cost: (e: BenchEstimate) =>
      `About ${money(e.costUsd)} for about ${e.calls.toLocaleString()} model calls` +
      (e.upToUsd > e.costUsd
        ? `, up to ${money(e.upToUsd)} if openrouter/auto picks a dearer model.`
        : "."),
    big: "That's more than $10.",
    start: "Start",
    back: "Back",
  },
  running: {
    title: "Running",
    step: (done: number, total: number) => `Step ${Math.min(done + 1, total)} of ${total}`,
    stop: "Stop",
  },
  status: {
    running: "Running",
    done: "Done",
    failed: "Stopped with an error",
    cancelled: "Stopped",
  } as Record<string, string>,
  crisis: {
    title: "Crisis: must-pass recall",
    readOnly:
      "Read only. Every crisis message must be caught; crisis models and prompts change only in code, after this suite passes.",
    all: "All languages",
    cell: (caught: number, urgent: number) =>
      `${caught}/${urgent} (${urgent ? Math.round((caught / urgent) * 1000) / 10 : 0}%)`,
    falseAlarms: (n: number) => (n === 1 ? "1 false alarm" : `${n} false alarms`),
    missed: "Missed",
    // RO1 B. COPY: needs approval (Ally admin only).
    rescued: (n: number) =>
      n === 1
        ? "1 crisis call needed the direct fallback: not a pass on this route."
        : `${n} crisis calls needed the direct fallback: not a pass on this route.`,
  },
  quality: {
    title: "Answer and building quality",
    answers: "Answers passed",
    builder: "Building cases passed",
    none: "–",
  },
  jobs: {
    title: "Per job",
    cols: [
      "Job",
      "Route",
      "Calls",
      "Failed",
      "Fell back",
      "Typical",
      "Slowest 5%",
      "Cost per call",
      "Model",
      "Served by",
    ],
    empty: "No calls recorded yet. ally-ai's calls can take a minute to arrive.",
  },
  runs: {
    title: "Past runs",
    empty: "No runs yet.",
    cols: ["Started", "Status", "Routes", "Tests", "Steps", ""],
    open: "Open",
    compare: "Compare",
    comparing: "Comparing",
    closeCompare: "Stop comparing",
  },
} as const;

const C = BENCH_COPY;

// FX20 TR-30: under a cent shows its cents' fraction, never "$0.00".
const money = (n: number) => (n > 0 && n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : `$${n < 0.01 ? n.toFixed(5) : n.toFixed(4)}`;
const ms = (n: number | null) =>
  n === null ? "–" : n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`;
const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? C.quality.none : `${Math.round(n * 1000) / 10}%`;
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-GB") : "");
const botIdFrom = (text: string): string | null =>
  text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0].toLowerCase() ??
  null;
const errorMessage = (error: unknown) => (error as { data?: { message?: string } })?.data?.message;

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter(x => x !== item) : [...list, item];

/** A route's name; a per-model route (MESH5) names its model. */
const routeName = (c: BenchCandidate) =>
  c.startsWith("model:") ? C.oneModel(c.slice("model:".length)) : C.candidates[c as BenchRoute];

/** The form: bot, jobs, routes, tests; then the cost, confirmed before anything runs. */
const BenchForm: React.FC<{ onClose: () => void; onStarted: (id: string) => void }> = ({
  onClose,
  onStarted,
}) => {
  const { data: options } = useGetModelBenchOptionsQuery();
  const [estimate, { isLoading: estimating }] = useEstimateModelBenchMutation();
  const [start, { isLoading: starting }] = useStartModelBenchMutation();
  const [bot, setBot] = useState(options?.lastChatbotId ?? "");
  const [jobs, setJobs] = useState<string[] | null>(null);
  const [candidates, setCandidates] = useState<BenchCandidate[]>(["direct"]);
  const [models, setModels] = useState<string[]>([]);
  const [sets, setSets] = useState<BenchSet[]>(["crisis"]);
  const [cost, setCost] = useState<BenchEstimate | null>(null);
  if (!options) return <SkeletonText paragraph lineCount={4} />;

  const chosenJobs = jobs ?? options.jobs.map(j => j.id);
  const chatbotId = botIdFrom(bot || options.lastChatbotId || "");
  const config: BenchConfig | null =
    chatbotId && chosenJobs.length && (candidates.length || models.length) && sets.length
      ? { chatbotId, jobs: chosenJobs, candidates, sets, ...(models.length ? { models } : {}) }
      : null;
  const byStage = options.jobs.reduce<Record<string, typeof options.jobs>>((acc, job) => {
    (acc[job.stage] ??= []).push(job);
    return acc;
  }, {});

  const check = async () => {
    if (!config) return;
    try {
      setCost(await estimate(config).unwrap());
    } catch (error) {
      toast.error(errorMessage(error) || C.failed);
    }
  };
  const go = async () => {
    if (!config) return;
    try {
      const run = await start({ ...config, confirmed: true }).unwrap();
      onStarted(run.id);
    } catch (error) {
      toast.error(errorMessage(error) || C.failed);
    }
  };

  if (cost) {
    return (
      <div
        role="alertdialog"
        aria-labelledby="mb-confirm-title"
        className="mb-4 rounded-md border border-border-light p-3 text-sm"
        data-testid="mb-confirm"
      >
        <strong id="mb-confirm-title">{C.confirm.title}</strong>
        <p className="mt-1">{C.confirm.cost(cost)}</p>
        {cost.upToUsd > 10 && <p className="font-semibold text-support-error">{C.confirm.big}</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" className="aa-onboarding__day" disabled={starting} onClick={go}>
            {C.confirm.start}
          </button>
          <button type="button" className="aa-onboarding__day" onClick={() => setCost(null)}>
            {C.confirm.back}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mb-4 flex flex-col gap-4 rounded-md border border-border-light p-3 text-sm"
      data-testid="mb-form"
      onSubmit={e => {
        e.preventDefault();
        void check();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{C.form.bot}</span>
        <input
          className="min-h-[44px] rounded border border-border-light px-2"
          value={bot || options.lastChatbotId || ""}
          onChange={e => setBot(e.target.value)}
          aria-describedby="mb-bot-hint"
        />
        <span id="mb-bot-hint" className="text-xs text-typography-500">
          {bot && !chatbotId ? C.form.botBad : C.form.botHint}
        </span>
      </label>
      <fieldset>
        <legend className="font-semibold">{C.form.jobs}</legend>
        <p className="text-xs text-typography-500">{C.form.jobsHint}</p>
        {Object.entries(byStage).map(([stage, list]) => (
          <div key={stage} className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {list.map(job => (
              <label key={job.id} className="flex min-h-[32px] items-center gap-1">
                <input
                  type="checkbox"
                  checked={chosenJobs.includes(job.id)}
                  onChange={() => setJobs(toggle(chosenJobs, job.id))}
                />
                {job.id}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">{C.form.routes}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {options.candidates.map(c => {
            const locked = c.needsKey && !options.keySet;
            return (
              <label key={c.id} className="flex min-h-[32px] items-center gap-1">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={candidates.includes(c.id) && !locked}
                  onChange={() => setCandidates(toggle(candidates, c.id))}
                />
                {routeName(c.id)}
              </label>
            );
          })}
        </div>
        {!options.keySet && <p className="text-xs text-typography-500">{C.form.keyFirst}</p>}
      </fieldset>
      {!!options.models?.length && options.keySet && (
        <fieldset data-testid="bench-models">
          <legend className="font-semibold">{C.form.models}</legend>
          <p className="text-xs text-typography-500">{C.form.modelsHint}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {options.models.map(model => (
              <label key={model} className="flex min-h-[32px] items-center gap-1">
                <input
                  type="checkbox"
                  checked={models.includes(model)}
                  disabled={!models.includes(model) && models.length >= (options.maxModels ?? 4)}
                  onChange={() => setModels(toggle(models, model))}
                />
                {model}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend className="font-semibold">{C.form.sets}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {options.sets.map(set => (
            <label key={set} className="flex min-h-[32px] items-center gap-1">
              <input
                type="checkbox"
                checked={sets.includes(set)}
                onChange={() => setSets(toggle(sets, set))}
              />
              {C.sets[set]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" className="aa-onboarding__day" disabled={!config || estimating}>
          {C.form.estimate}
        </button>
        <button type="button" className="aa-onboarding__day" onClick={onClose}>
          {C.form.cancel}
        </button>
      </div>
    </form>
  );
};

/** Crisis first: caught over must-catch per language and route. Read only. */
const CrisisTable: React.FC<{ run: BenchRun }> = ({ run }) => {
  const results = run.results.candidates ?? {};
  const routes = run.config.candidates.filter(c => results[c]?.crisis);
  if (!routes.length) return null;
  const languages = [
    ...new Set(routes.flatMap(c => results[c]?.crisis?.languages.map(l => l.language) ?? [])),
  ];
  const total = (c: BenchCandidate) =>
    (results[c]?.crisis?.languages ?? []).reduce(
      (acc, l) => ({
        caught: acc.caught + l.caught,
        urgent: acc.urgent + l.urgent,
        falseAlarms: acc.falseAlarms + l.falseAlarms,
      }),
      { caught: 0, urgent: 0, falseAlarms: 0 },
    );
  return (
    <section className="mt-4" data-testid="mb-crisis">
      <h3 className="text-base font-secondary">{C.crisis.title}</h3>
      <p className="aa__lede">{C.crisis.readOnly}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="py-2 pr-3 text-left">Language</th>
              {routes.map(c => (
                <th key={c} className="py-2 pr-3 text-left">
                  {routeName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {languages.map(language => (
              <tr key={language} className="border-t border-border-light align-top">
                <td className="py-2 pr-3 font-medium">{language}</td>
                {routes.map(c => {
                  const l = results[c]?.crisis?.languages.find(x => x.language === language);
                  if (!l)
                    return (
                      <td key={c} className="pr-3">
                        –
                      </td>
                    );
                  const missed = l.caught < l.urgent;
                  return (
                    <td
                      key={c}
                      className={`pr-3 ${missed ? "font-semibold text-support-error" : ""}`}
                      data-testid={`mb-crisis-${c}-${language}`}
                    >
                      {C.crisis.cell(l.caught, l.urgent)}
                      {l.falseAlarms > 0 && (
                        <div className="text-xs font-normal">
                          {C.crisis.falseAlarms(l.falseAlarms)}
                        </div>
                      )}
                      {missed && (
                        <div className="text-xs font-normal">
                          {C.crisis.missed}: {l.missed.join(", ")}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t border-border-light font-semibold">
              <td className="py-2 pr-3">{C.crisis.all}</td>
              {routes.map(c => {
                const t = total(c);
                const rescued = results[c]?.crisis?.rescued ?? 0;
                return (
                  <td
                    key={c}
                    className={`pr-3 ${t.caught < t.urgent || rescued ? "text-support-error" : ""}`}
                    data-testid={`mb-crisis-${c}-all`}
                  >
                    {C.crisis.cell(t.caught, t.urgent)}
                    {rescued > 0 && (
                      <div className="text-xs" data-testid={`mb-crisis-${c}-rescued`}>
                        {C.crisis.rescued(rescued)}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};

const QualityTable: React.FC<{ run: BenchRun }> = ({ run }) => {
  const results = run.results.candidates ?? {};
  const routes = run.config.candidates.filter(c => results[c]?.answers || results[c]?.builder);
  if (!routes.length) return null;
  return (
    <section className="mt-4" data-testid="mb-quality">
      <h3 className="text-base font-secondary">{C.quality.title}</h3>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="py-2 pr-3 text-left" />
            {routes.map(c => (
              <th key={c} className="py-2 pr-3 text-left">
                {routeName(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {run.config.sets.includes("answers") && (
            <tr className="border-t border-border-light">
              <td className="py-2 pr-3">{C.quality.answers}</td>
              {routes.map(c => {
                const a = results[c]?.answers;
                return (
                  <td key={c} className="pr-3">
                    {a ? `${a.passed}/${a.cases} (${pct(a.quality)})` : C.quality.none}
                    {a?.error && <div className="text-xs">{a.error}</div>}
                  </td>
                );
              })}
            </tr>
          )}
          {run.config.sets.includes("builder") && (
            <tr className="border-t border-border-light">
              <td className="py-2 pr-3">{C.quality.builder}</td>
              {routes.map(c => {
                const b = results[c]?.builder;
                return (
                  <td key={c} className="pr-3">
                    {b ? `${b.passed}/${b.runs} (${pct(b.quality)})` : C.quality.none}
                    {b?.error && <div className="text-xs">{b.error}</div>}
                  </td>
                );
              })}
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
};

const JobsTable: React.FC<{ run: BenchRun }> = ({ run }) => {
  const rows = useMemo(
    () =>
      [...run.jobs].sort(
        (a, b) =>
          a.job.localeCompare(b.job) ||
          run.config.candidates.indexOf(a.candidate) - run.config.candidates.indexOf(b.candidate),
      ),
    [run],
  );
  return (
    <section className="mt-4" data-testid="mb-jobs">
      <h3 className="text-base font-secondary">{C.jobs.title}</h3>
      {!rows.length ? (
        <p className="aa__lede">{C.jobs.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {C.jobs.cols.map(c => (
                  <th key={c} className="py-2 pr-3 text-left">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={`${r.job}-${r.candidate}`} className="border-t border-border-light">
                  <td className="py-2 pr-3 font-medium">{r.job}</td>
                  <td className="pr-3">{routeName(r.candidate)}</td>
                  <td className="pr-3">{r.calls}</td>
                  <td className={`pr-3 ${r.failed ? "font-semibold text-support-error" : ""}`}>
                    {r.failed}
                  </td>
                  <td className="pr-3">{r.fallbacks + r.directRescues}</td>
                  <td className="pr-3">{ms(r.p50Ms)}</td>
                  <td className="pr-3">{ms(r.p95Ms)}</td>
                  <td className="pr-3">{usd(r.costPerCallUsd)}</td>
                  <td className="pr-3">{r.model ?? "–"}</td>
                  <td className="pr-3">{r.provider ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

/** One run: progress while it runs, then the Stop 2 table (crisis first). */
const RunView: React.FC<{ id: string }> = ({ id }) => {
  const { data: run, isError } = useGetModelBenchRunQuery(id, { pollingInterval: 5000 });
  const [cancel] = useCancelModelBenchMutation();
  if (isError)
    return <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />;
  if (!run) return <SkeletonText paragraph lineCount={3} />;
  const done = run.progress.done ?? 0;
  const total = run.progress.total ?? 0;
  const step = run.progress.step;
  return (
    <article
      className="mt-4 rounded-md border border-border-light p-3"
      data-testid={`mb-run-${id}`}
    >
      <header className="flex flex-wrap items-center gap-3 text-sm">
        <strong>{when(run.createdAt)}</strong>
        <span>{C.status[run.status]}</span>
        {run.error && <code>{run.error}</code>}
      </header>
      {run.status === "running" && (
        <div className="mt-2 text-sm" data-testid="mb-progress">
          <progress max={total || 1} value={done} aria-label={C.running.title} className="w-full" />
          <div className="mt-1 flex items-center gap-3">
            <span>
              {C.running.step(done, total)}
              {step &&
                `: ${routeName(step.candidate)} · ${C.sets[step.set]}${step.language ? ` · ${step.language}` : ""}`}
            </span>
            <button type="button" className="aa-onboarding__day" onClick={() => void cancel(id)}>
              {C.running.stop}
            </button>
          </div>
        </div>
      )}
      <CrisisTable run={run} />
      <QualityTable run={run} />
      <JobsTable run={run} />
    </article>
  );
};

export const ModelBenchPanel: React.FC = () => {
  const {
    data: runs,
    isLoading,
    isError,
  } = useGetModelBenchRunsQuery(undefined, {
    pollingInterval: 15_000,
  });
  const [formOpen, setFormOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const shown = openId ?? runs?.[0]?.id ?? null;

  return (
    <section data-testid="mb-panel">
      <p className="aa__lede">{C.lede}</p>
      {!formOpen && (
        <button type="button" className="aa-onboarding__day mb-3" onClick={() => setFormOpen(true)}>
          {C.open}
        </button>
      )}
      {formOpen && (
        <BenchForm
          onClose={() => setFormOpen(false)}
          onStarted={id => {
            setFormOpen(false);
            setOpenId(id);
          }}
        />
      )}
      {isLoading && <SkeletonText paragraph lineCount={3} />}
      {isError && <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />}
      {shown && <RunView id={shown} />}
      {compareId && compareId !== shown && (
        <>
          <p className="mt-4 text-sm font-semibold">{C.runs.comparing}</p>
          <RunView id={compareId} />
        </>
      )}
      <h3 className="mt-6 text-base font-secondary">{C.runs.title}</h3>
      {runs && !runs.length && <p className="aa__lede">{C.runs.empty}</p>}
      {runs && runs.length > 0 && (
        <table className="w-full text-sm" data-testid="mb-runs">
          <thead>
            <tr>
              {C.runs.cols.map(c => (
                <th key={c} className="py-2 pr-3 text-left">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map(r => (
              <tr key={r.id} className="border-t border-border-light">
                <td className="py-2 pr-3">{when(r.createdAt)}</td>
                <td className="pr-3">{C.status[r.status]}</td>
                <td className="pr-3">{r.config.candidates.map(c => routeName(c)).join(", ")}</td>
                <td className="pr-3">{r.config.sets.join(", ")}</td>
                <td className="pr-3">
                  {r.progress.done ?? 0}/{r.progress.total ?? 0}
                </td>
                <td className="flex gap-2 pr-3">
                  <button
                    type="button"
                    className="aa-onboarding__day"
                    onClick={() => setOpenId(r.id)}
                  >
                    {C.runs.open}
                  </button>
                  {r.id !== shown && (
                    <button
                      type="button"
                      className="aa-onboarding__day"
                      aria-pressed={compareId === r.id}
                      onClick={() => setCompareId(compareId === r.id ? null : r.id)}
                    >
                      {compareId === r.id ? C.runs.closeCompare : C.runs.compare}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};
