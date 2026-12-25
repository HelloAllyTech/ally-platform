import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton, Combobox, Input } from "@ally-ui-mono/design-system";
import {
  type ModelRouterJob,
  useGetModelRouterLiveQuery,
  useGetModelRouterOverviewQuery,
  useRemoveModelRouterKeyMutation,
  useResetModelRouterJobMutation,
  useSetModelRouterAllowlistMutation,
  useSetModelRouterEmergencyMutation,
  useSetModelRouterJobModelsMutation,
  useSetModelRouterJobRouteMutation,
  useSetModelRouterKeyMutation,
  useTestModelRouterKeyMutation,
} from "@api";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { InlineNotification, SkeletonText } from "@components/design-system-v2/adapters/Feedback";

/** MESH1: Assistants admin → Models & routing. // COPY: needs approval */
const C = {
  failed: "Couldn't load the router settings. Refresh to try again.",
  saved: "Saved. Every Assistant uses it within a minute.",
  saveFailed: "Couldn't save that.",
  codeDefault: "Code default",
  todays: "Today's model",
  // FX20 H (TEXTS-FX20 H1, staff only).
  runsOn: (m: string) => `Runs on ${m}`,
  retires: (d: string) => `Retires ${d}`,
  changed: (when: string) => `Changed ${when}`,
  status: {
    title: "Router in this environment",
    off: "Off. Every Assistant call goes straight to OpenAI, as today. You can map and switch on jobs now; nothing goes through OpenRouter until an engineer turns the router on for this environment.",
    on: (n: number) =>
      n
        ? `On. ${n} ${n === 1 ? "job goes" : "jobs go"} through OpenRouter.`
        : "On, but no job is switched on yet.",
    keyNone: "No OpenRouter key yet.",
    keySet: (source: string, last4: string) =>
      `OpenRouter key ending ${last4}, ${source === "screen" ? "set here" : "from the server settings"}.`,
    emergencyOn: "Emergency switch is ON: every call goes straight to its vendor.",
  },
  live: {
    windows: { "1h": "Last hour", "24h": "Last 24 hours", "7d": "Last 7 days" } as Record<
      string,
      string
    >,
    empty: "No Assistant model calls in this window.",
    cols: [
      "Job",
      "Route",
      "Calls",
      "Failed",
      "Fell back",
      "Via OpenRouter",
      "Typical",
      "Slowest 5%",
      "Cost",
      "Model",
      "Served by",
    ],
    routes: {
      openrouter: "OpenRouter",
      direct: "Direct",
      emergency_direct: "Emergency switch",
      crisis_direct_fallback: "Crisis rescue (direct)",
    } as Record<string, string>,
    errors: "Failures by reason",
    noErrors: "No failures in this window.",
  },
  map: {
    stages: {
      building: "Building the assistant",
      answering: "Answering a visitor",
      safety: "Safety",
      after: "After the reply",
      testing: "Testing",
    } as Record<string, string>,
    cols: ["Job", "Standard model", "Fallback model", "Through OpenRouter", ""],
    locked: "Changes only in code, after the crisis suite passes.",
    direct: "Always direct",
    reset: "Reset",
    save: "Save",
    cancel: "Cancel",
    edit: "Change",
  },
  list: {
    lede: "The models you can map to a job, and the ones builders can pick under Choose my own. OpenRouter names them by vendor: openai/…, anthropic/…, google/….",
    add: "Add a model",
    addPlaceholder: "e.g. anthropic/claude-haiku-5.5",
    remove: "Remove",
    save: "Save list",
    expired: "Past its date",
    noStrict: "No zero-retention provider (not for Strict bots)",
    fromCode: "This is the code's list. Saving makes it yours to change.",
  },
  key: {
    lede: "The key every Assistant call through OpenRouter uses. After saving, it's never shown again: only its last 4 characters.",
    none: "No key set.",
    from: (source: string) => (source === "screen" ? "Set here" : "From the server settings"),
    setBy: (when: string) => `Saved ${when}`,
    field: "OpenRouter key",
    save: "Save key",
    replace: "Replace key",
    remove: "Remove key",
    test: "Test key",
    cantStore:
      "This environment can't store keys yet: an engineer needs to set MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY.",
    testOk: (remaining: string, limit: string) =>
      `OpenRouter accepts it. ${remaining} left of ${limit}.`,
    noLimit: "no limit",
    confirmRemove:
      "Remove the key? Calls through OpenRouter stop until a key is set again (the server key is used if there is one).",
  },
  emergency: {
    lede: "On: every Assistant call that would go through OpenRouter goes straight to its vendor with Ally's own keys. Use it if OpenRouter is down or a key leaks. Takes effect within a minute.",
    label: "Send every call direct",
    on: "Emergency switch on.",
    off: "Emergency switch off.",
  },
} as const;

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-GB") : "");
const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
const ms = (n: number | null) =>
  n === null ? "–" : n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`;

const useSave = () => async (run: () => Promise<unknown>) => {
  try {
    await run();
    toast.success(C.saved);
  } catch (error) {
    const message = (error as { data?: { message?: string } })?.data?.message;
    toast.error(message || C.saveFailed);
  }
};

/** The router's state in one line each; shown at the top of every view. */
const StatusBar: React.FC = () => {
  const { data } = useGetModelRouterOverviewQuery();
  if (!data) return null;
  const s = data.status;
  const on = data.jobs.filter(j => j.onOpenRouter).length;
  return (
    <div
      className="mb-4 flex flex-col gap-1 rounded-md border border-border-light p-3 text-sm"
      data-testid="mr-status"
    >
      <strong className="text-typography-900">{C.status.title}</strong>
      <span>{s.routerEnabled ? C.status.on(on) : C.status.off}</span>
      <span>
        {s.key.source === "none"
          ? C.status.keyNone
          : C.status.keySet(s.key.source, s.key.last4 ?? "")}
      </span>
      {s.sendAllDirect && (
        <span className="font-semibold text-support-error">{C.status.emergencyOn}</span>
      )}
    </div>
  );
};

export const ModelsLivePanel: React.FC = () => {
  const [window, setWindow] = useState("24h");
  const { data, isLoading, isError } = useGetModelRouterLiveQuery(window, {
    pollingInterval: 60_000,
  });
  return (
    <section data-testid="mr-live">
      <StatusBar />
      <div role="group" aria-label="Window" className="mb-3 flex gap-2">
        {Object.entries(C.live.windows).map(([id, label]) => (
          <DsButton
            size="sm"
            variant={window === id ? "primary" : "secondary"}
            key={id}
            type="button"
            aria-pressed={window === id}
            onClick={() => setWindow(id)}
          >
            {label}
          </DsButton>
        ))}
      </div>
      {isLoading && <SkeletonText paragraph lineCount={4} />}
      {isError && <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />}
      {data && !data.jobs.length && <p className="aa__lede">{C.live.empty}</p>}
      {data && data.jobs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="mr-live-table">
            <thead>
              <tr>
                {C.live.cols.map(c => (
                  <th key={c} className="py-2 pr-3 text-left">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.jobs.map(j => (
                <tr key={`${j.job}:${j.route ?? ""}`} className="border-t border-border-light">
                  <td className="py-2 pr-3 font-medium">{j.job}</td>
                  <td className="pr-3">{j.route ? (C.live.routes[j.route] ?? j.route) : "–"}</td>
                  <td className="pr-3">{j.calls.toLocaleString()}</td>
                  <td
                    className={`pr-3 ${j.failed / j.calls >= 0.1 ? "font-semibold text-support-error" : ""}`}
                  >
                    {j.failed ? `${j.failed} (${Math.round((j.failed / j.calls) * 100)}%)` : "0"}
                  </td>
                  <td className="pr-3">{j.fallbacks}</td>
                  <td className="pr-3">{j.viaOpenRouter}</td>
                  <td className="pr-3">{ms(j.p50Ms)}</td>
                  <td className="pr-3">{ms(j.p95Ms)}</td>
                  <td className="pr-3">{usd(j.costUsd)}</td>
                  <td className="pr-3">{j.topModel ?? "–"}</td>
                  <td className="pr-3">{j.topProvider ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <>
          <h3 className="mt-6 text-base font-secondary">{C.live.errors}</h3>
          {data.errors.length ? (
            <ul className="mt-2 text-sm" data-testid="mr-live-errors">
              {data.errors.map(e => (
                <li key={`${e.job}-${e.errorCode}`}>
                  {e.job}: <code>{e.errorCode ?? "error"}</code> × {e.calls} · {when(e.lastSeen)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="aa__lede">{C.live.noErrors}</p>
          )}
        </>
      )}
    </section>
  );
};

const ModelSelect: React.FC<{
  id: string;
  label: string;
  value: string;
  options: readonly string[];
  codeLabel: string;
  onChange: (v: string) => void;
}> = ({ id, label, value, options, codeLabel, onChange }) => (
  <Combobox
    id={id}
    aria-label={label}
    value={value}
    onValueChange={onChange}
    options={[{ value: "", label: codeLabel }, ...options.map(m => ({ value: m, label: m }))]}
  />
);

const JobRow: React.FC<{ job: ModelRouterJob; models: readonly string[] }> = ({ job, models }) => {
  const save = useSave();
  const [setModels, { isLoading: saving }] = useSetModelRouterJobModelsMutation();
  const [reset] = useResetModelRouterJobMutation();
  const [setRoute, { isLoading: routing }] = useSetModelRouterJobRouteMutation();
  const [editing, setEditing] = useState(false);
  const [model, setModel] = useState(job.model ?? "");
  const [fallback, setFallback] = useState(job.fallbackModel ?? "");
  const overridden = Boolean(job.changedAt);
  const codeLabel = (m: string | null) => (m ? `${C.codeDefault}: ${m}` : C.todays);
  return (
    <tr className="border-t border-border-light align-top" data-testid={`mr-job-${job.id}`}>
      <td className="py-2 pr-3">
        <div className="font-medium">{job.id}</div>
        {overridden && (
          <div className="text-xs text-typography-500">{C.changed(when(job.changedAt))}</div>
        )}
      </td>
      {editing ? (
        <>
          <td className="pr-3">
            <ModelSelect
              id={`mr-${job.id}-model`}
              label={`${job.id}: ${C.map.cols[1]}`}
              value={model}
              options={models}
              codeLabel={codeLabel(job.codeModel)}
              onChange={setModel}
            />
          </td>
          <td className="pr-3">
            <ModelSelect
              id={`mr-${job.id}-fallback`}
              label={`${job.id}: ${C.map.cols[2]}`}
              value={fallback}
              options={models}
              codeLabel={codeLabel(job.codeFallbackModel)}
              onChange={setFallback}
            />
          </td>
        </>
      ) : (
        <>
          <td className="pr-3">
            <div>{job.model ?? C.todays}</div>
            {!job.model && job.runsOn && (
              <div className="text-xs text-typography-500">{C.runsOn(job.runsOn)}</div>
            )}
            {job.retiresOn && (
              <div
                className="text-xs font-medium text-red-700"
                data-testid={`mr-retires-${job.id}`}
              >
                {C.retires(retireDate(job.retiresOn))}
              </div>
            )}
          </td>
          <td className="pr-3">{job.fallbackModel ?? C.todays}</td>
        </>
      )}
      <td className="pr-3">
        {job.path === "openrouter" && !job.alwaysDirect ? (
          <CarbonToggle
            id={`mr-${job.id}-route`}
            labelText={`${job.id}: ${C.map.cols[3]}`}
            hideLabel
            size="sm"
            toggled={job.onOpenRouter}
            disabled={routing}
            onToggle={(on: boolean) =>
              void save(() => setRoute({ id: job.id, onOpenRouter: on }).unwrap())
            }
          />
        ) : (
          <span className="text-xs">{C.map.direct}</span>
        )}
      </td>
      <td className="whitespace-nowrap">
        {!job.editable ? (
          <span className="text-xs text-typography-500">
            {job.path === "openrouter" ? C.map.locked : ""}
          </span>
        ) : editing ? (
          <>
            <DsButton
              size="sm"
              variant="secondary"
              type="button"
              disabled={saving}
              onClick={() =>
                void save(async () => {
                  await setModels({
                    id: job.id,
                    model: model || null,
                    fallbackModel: fallback || null,
                  }).unwrap();
                  setEditing(false);
                })
              }
            >
              {C.map.save}
            </DsButton>{" "}
            <DsButton size="sm" variant="secondary" type="button" onClick={() => setEditing(false)}>
              {C.map.cancel}
            </DsButton>
          </>
        ) : (
          <>
            <DsButton size="sm" variant="secondary" type="button" onClick={() => setEditing(true)}>
              {C.map.edit}
            </DsButton>
            {overridden && (
              <>
                {" "}
                <DsButton
                  size="sm"
                  variant="secondary"
                  type="button"
                  onClick={() => void save(() => reset(job.id).unwrap())}
                >
                  {C.map.reset}
                </DsButton>
              </>
            )}
          </>
        )}
      </td>
    </tr>
  );
};

export const ModelMapPanel: React.FC = () => {
  const { data, isLoading, isError } = useGetModelRouterOverviewQuery();
  const groups = useMemo(() => {
    const out = new Map<string, ModelRouterJob[]>();
    for (const stage of Object.keys(C.map.stages)) out.set(stage, []);
    data?.jobs.forEach(j => out.get(j.stage)?.push(j));
    return [...out].filter(([, jobs]) => jobs.length);
  }, [data]);
  if (isLoading) return <SkeletonText paragraph lineCount={6} />;
  if (isError || !data)
    return <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />;
  return (
    <section data-testid="mr-map">
      <StatusBar />
      {groups.map(([stage, jobs]) => (
        <div key={stage} className="mb-6">
          <h3 className="text-base font-secondary">{C.map.stages[stage]}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {C.map.cols.map((c, i) => (
                    <th key={i} className="py-2 pr-3 text-left">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {jobs.map(j => (
                  <JobRow key={j.id} job={j} models={data.models.list} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
};

export const ModelListPanel: React.FC = () => {
  const { data, isLoading, isError } = useGetModelRouterOverviewQuery();
  const [saveList, { isLoading: saving }] = useSetModelRouterAllowlistMutation();
  const save = useSave();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [adding, setAdding] = useState("");
  if (isLoading) return <SkeletonText paragraph lineCount={4} />;
  if (isError || !data)
    return <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />;
  const list = draft ?? [...data.models.list];
  const expired = new Set(data.models.expired);
  const noStrict = new Set(data.models.noStrictProvider);
  return (
    <section data-testid="mr-list">
      <p className="aa__lede">{C.list.lede}</p>
      {data.models.source === "code" && (
        <p className="text-xs text-typography-500">{C.list.fromCode}</p>
      )}
      <ul className="my-3 flex flex-col gap-2">
        {list.map(m => (
          <li
            key={m}
            className="flex flex-wrap items-center gap-2 text-sm"
            data-testid={`mr-model-${m}`}
          >
            <span className="font-medium">{m}</span>
            {expired.has(m) && (
              <Tag type="red" size="sm">
                {C.list.expired}
              </Tag>
            )}
            {noStrict.has(m) && (
              <Tag type="warm-gray" size="sm">
                {C.list.noStrict}
              </Tag>
            )}
            <DsButton
              size="sm"
              variant="secondary"
              type="button"
              onClick={() => setDraft(list.filter(x => x !== m))}
            >
              {C.list.remove}
            </DsButton>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={e => {
          e.preventDefault();
          const id = adding.trim();
          if (id && !list.includes(id)) setDraft([...list, id].sort());
          setAdding("");
        }}
      >
        <label htmlFor="mr-add-model" className="sr-only">
          {C.list.add}
        </label>
        <div className="flex-1">
          <Input
            id="mr-add-model"
            placeholder={C.list.addPlaceholder}
            value={adding}
            onChange={e => setAdding(e.target.value)}
          />
        </div>
        <DsButton size="sm" variant="secondary" type="submit">
          {C.list.add}
        </DsButton>
      </form>
      {draft && (
        <p className="mt-3">
          <DsButton
            size="sm"
            variant="primary"
            type="button"
            aria-pressed
            disabled={saving}
            onClick={() =>
              void save(async () => {
                await saveList(draft).unwrap();
                setDraft(null);
              })
            }
          >
            {C.list.save}
          </DsButton>
        </p>
      )}
    </section>
  );
};

export const ModelKeyPanel: React.FC = () => {
  const { data, isLoading, isError } = useGetModelRouterOverviewQuery();
  const [setKey, { isLoading: saving }] = useSetModelRouterKeyMutation();
  const [removeKey] = useRemoveModelRouterKeyMutation();
  const [testKey, { data: test, isLoading: testing }] = useTestModelRouterKeyMutation();
  const save = useSave();
  const [value, setValue] = useState("");
  const [confirming, setConfirming] = useState(false);
  if (isLoading) return <SkeletonText paragraph lineCount={3} />;
  if (isError || !data)
    return <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />;
  const k = data.status.key;
  return (
    <section data-testid="mr-key">
      <p className="aa__lede">{C.key.lede}</p>
      <p className="my-2 text-sm" data-testid="mr-key-status">
        {k.source === "none"
          ? C.key.none
          : `${C.key.from(k.source)} · …${k.last4}${k.setAt ? ` · ${C.key.setBy(when(k.setAt))}` : ""}`}
      </p>
      {!k.canStore && (
        <InlineNotification kind="warning" lowContrast hideCloseButton title={C.key.cantStore} />
      )}
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={e => {
          e.preventDefault();
          if (!value.trim()) return;
          void save(async () => {
            await setKey(value.trim()).unwrap();
            setValue("");
          });
        }}
      >
        <label htmlFor="mr-key-input" className="sr-only">
          {C.key.field}
        </label>
        <div className="flex-1">
          <Input
            id="mr-key-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={C.key.field}
            value={value}
            onChange={e => setValue(e.target.value)}
            disabled={!k.canStore}
          />
        </div>
        <DsButton
          size="sm"
          variant="secondary"
          type="submit"
          disabled={saving || !k.canStore || !value.trim()}
        >
          {k.source === "screen" ? C.key.replace : C.key.save}
        </DsButton>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        <DsButton
          size="sm"
          variant="secondary"
          type="button"
          disabled={testing || k.source === "none"}
          onClick={() => void testKey()}
        >
          {C.key.test}
        </DsButton>
        {k.source === "screen" && !confirming && (
          <DsButton size="sm" variant="secondary" type="button" onClick={() => setConfirming(true)}>
            {C.key.remove}
          </DsButton>
        )}
      </div>
      {confirming && (
        <div
          className="mt-3 rounded-md border border-border-light p-3 text-sm"
          role="alertdialog"
          aria-label={C.key.remove}
        >
          <p>{C.key.confirmRemove}</p>
          <DsButton
            size="sm"
            variant="secondary"
            type="button"
            onClick={() =>
              void save(async () => {
                await removeKey().unwrap();
                setConfirming(false);
              })
            }
          >
            {C.key.remove}
          </DsButton>{" "}
          <DsButton
            size="sm"
            variant="secondary"
            type="button"
            onClick={() => setConfirming(false)}
          >
            {C.map.cancel}
          </DsButton>
        </div>
      )}
      {test && (
        <p className="mt-3 text-sm" data-testid="mr-key-test">
          {test.ok
            ? C.key.testOk(
                usd(test.remaining ?? null) === "–" ? C.key.noLimit : usd(test.remaining),
                test.limit === null ? C.key.noLimit : usd(test.limit),
              )
            : test.error}
        </p>
      )}
    </section>
  );
};

export const ModelEmergencyPanel: React.FC = () => {
  const { data, isLoading, isError } = useGetModelRouterOverviewQuery();
  const [setEmergency, { isLoading: saving }] = useSetModelRouterEmergencyMutation();
  if (isLoading) return <SkeletonText paragraph lineCount={2} />;
  if (isError || !data)
    return <InlineNotification kind="error" lowContrast hideCloseButton title={C.failed} />;
  return (
    <section data-testid="mr-emergency">
      <p className="aa__lede">{C.emergency.lede}</p>
      <CarbonToggle
        id="mr-emergency-toggle"
        labelText={C.emergency.label}
        size="sm"
        toggled={data.status.sendAllDirect}
        disabled={saving}
        onToggle={async (on: boolean) => {
          try {
            await setEmergency(on).unwrap();
            toast.success(on ? C.emergency.on : C.emergency.off);
          } catch {
            toast.error(C.saveFailed);
          }
        }}
      />
      {data.status.sendAllDirectChangedAt && (
        <p className="mt-2 text-xs text-typography-500">
          {C.changed(when(data.status.sendAllDirectChangedAt))}
        </p>
      )}
    </section>
  );
};

/** FX20 H: an end date as staff read it ("14 Jan 2027"); the raw value if it isn't a date. */
export function retireDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}
