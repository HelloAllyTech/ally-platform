import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  hubErrorMessage,
  type HubModelRole,
  type HubSettings,
  useUpdateHubGeneralMutation,
  useUpdateHubModelsMutation,
} from "@api/productHub";
import {
  type HubAgentRun,
  type HubAgentSettings as Values,
  type HubAgentSource,
  useGetHubAgentRunQuery,
  useGetHubAgentRunsQuery,
  useRunHubAgentNowMutation,
  useUpdateHubAgentSettingsMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy, hubModelsCopy } from "../copy";
import { Button } from "../HubButton";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import {
  gradesItself,
  MODEL_ROLES,
  ModelFields,
  type ModelsDraft,
  savedModels,
} from "./ModelFields";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { SettingsCard, SettingsHead, SettingsSaveBar } from "./SettingsParts";
import { Checkbox, InlineLoading, Select, TextInput } from "../HubControls";

const c = hubAgentCopy.settings;
const r = hubAgentCopy.run;

const SOURCE_GROUPS: { name: string; sources: HubAgentSource[] }[] = [
  { name: c.groups.people, sources: ["notes", "draft_answers", "hub_questions", "issue_reports"] },
  {
    name: c.groups.tools,
    sources: ["pm_agent", "bug_hunter", "ux_signals", "quality_judges", "org_usage", "analytics"],
  },
  {
    name: c.groups.plans,
    sources: ["strategy_questions", "shipped", "roadmap_ideas", "codebase", "web"],
  },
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
  if (d.by === "agent") return d.reason.replace(/^not a good opportunity by our definitions: /, "");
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

/** A value on the page, and what is saved: the same thing, however it is written. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Only the edits that still differ from what is saved. */
const changedOnly = <T extends object>(edits: Partial<T>, saved: Partial<T>): Partial<T> =>
  Object.fromEntries(
    Object.entries(edits).filter(([k, v]) => !same(v, saved[k as keyof T])),
  ) as Partial<T>;

type Set = <K extends keyof Values>(k: K, v: Values[K]) => void;
/** The two General switches this page holds (they were on People until 12-23). */
type Switches = { researchWebSearch: boolean; composerAgent: boolean };

const splitTotal = (v: Values) =>
  (v.bucketLane ?? 0) + (v.bucketEmerging ?? 0) + (v.bucketWildcard ?? 0);

/** One whole-number (or money) setting. */
const NumberField: React.FC<{
  name: keyof Values;
  label: string;
  values: Values;
  set: Set;
  hint?: string;
}> = ({ name, label, values, set, hint }) => {
  const value = (values[name] as number | undefined) ?? 0;
  return (
    <TextInput
      id={`hub-agent-${name}`}
      labelText={label}
      helperText={hint}
      type="number"
      min={0}
      value={Number.isNaN(value) ? "" : String(value)}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
        set(name, (e.target.value === "" ? NaN : Number(e.target.value)) as never)
      }
    />
  );
};

/** 12-25: a least and a most, side by side, with one line on what they do. */
const LeastAndMost: React.FC<{
  title: string;
  note: string;
  least: keyof Values;
  most: keyof Values;
  values: Values;
  set: Set;
}> = ({ title, note, least, most, values, set }) => (
  <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
    <legend className="pb-2 text-sm font-semibold">{title}</legend>
    <div className="grid grid-cols-2 gap-4">
      <NumberField name={least} label={c.atLeast} values={values} set={set} />
      <NumberField name={most} label={c.atMost} values={values} set={set} />
    </div>
    <p className="m-0 max-w-[640px] text-xs text-typography-700">{note}</p>
  </fieldset>
);

const Tick: React.FC<{
  id: string;
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}> = ({ id, label, checked, onChange }) => (
  <Checkbox
    id={id}
    labelText={label}
    checked={checked}
    onChange={(_e: unknown, state: { checked: boolean }) => onChange(state.checked)}
  />
);

/**
 * Settings › Agent (12-23, canvas; "Hub agent" and "Models" until then, and two switches from
 * People): when the Hub agent runs, what it reads, what it may spend and which models the Hub
 * uses. One Save for the page. What a proposal needs is on "How things get decided". Only people
 * who edit Hub Settings reach this tab (ally-be refuses the runs to anyone else).
 */
export const HubAgentSettings: React.FC<{ settings: HubSettings }> = ({ settings }) => {
  const { hubAgent: saved, models: view, general } = settings;
  // Only what was changed here: a save, or someone else's, settles the rest by itself.
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [modelEdits, setModelEdits] = useState<Partial<ModelsDraft>>({});
  const [switchEdits, setSwitchEdits] = useState<Partial<Switches>>({});
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [saveAgent] = useUpdateHubAgentSettingsMutation();
  const [saveModels] = useUpdateHubModelsMutation();
  const [saveGeneral] = useUpdateHubGeneralMutation();
  const [saving, setSaving] = useState(false);
  if (!saved) return null; // An older ally-be: nothing to show.

  const values: Values = { ...saved, ...edits };
  const set: Set = (k, v) => {
    setNotice(null);
    setEdits(prev => ({ ...prev, [k]: v }));
  };
  const modelsSaved = savedModels(view);
  const models: ModelsDraft = { ...modelsSaved, ...modelEdits };
  const switchesSaved: Switches = {
    researchWebSearch: general?.researchWebSearch !== false,
    composerAgent: !!general?.composerAgent,
  };
  const switches: Switches = { ...switchesSaved, ...switchEdits };
  const setSwitch = (k: keyof Switches, on: boolean) => {
    setNotice(null);
    setSwitchEdits(prev => ({ ...prev, [k]: on }));
  };

  const agentPatch = changedOnly<Values>(edits, saved);
  const modelPatch = changedOnly<ModelsDraft>(modelEdits, modelsSaved);
  const switchPatch = changedOnly<Switches>(switchEdits, switchesSaved);
  const any = (patch: object) => Object.keys(patch).length > 0;
  const dirty = any(agentPatch) || any(modelPatch) || any(switchPatch);
  const total = splitTotal(values);
  const problem = Object.values(agentPatch).some(v => typeof v === "number" && Number.isNaN(v))
    ? c.emptyNumber
    : (values.minPerDay ?? 0) > (values.maxPerDay ?? Infinity)
      ? c.leastOverMost(c.perDay)
      : (values.questionsMin ?? 0) > (values.questionsMax ?? Infinity)
        ? c.leastOverMost(c.perOpportunity)
        : values.bucketLane !== undefined && total !== 100
          ? c.mixSum(total)
          : any(modelPatch) && view && gradesItself(view, models)
            ? hubModelsCopy.sameModel
            : null;

  const onSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      if (any(agentPatch)) await saveAgent(agentPatch).unwrap();
      if (any(modelPatch)) {
        const body: Partial<Record<HubModelRole, string | null>> = {};
        for (const role of MODEL_ROLES)
          if (role in modelPatch) body[role] = modelPatch[role] || null;
        await saveModels(body).unwrap();
      }
      if (any(switchPatch)) await saveGeneral(switchPatch).unwrap();
      setNotice({ kind: "success", text: c.savedAll });
    } catch (e) {
      // What did save is now what is saved; the rest stays on the page to try again.
      setNotice({ kind: "error", text: hubErrorMessage(e, c.failedAll) });
    } finally {
      setSaving(false);
    }
  };
  const onDiscard = () => {
    setEdits({});
    setModelEdits({});
    setSwitchEdits({});
    setNotice(null);
  };

  return (
    <div className="relative flex flex-col gap-6" data-testid="hub-agent-settings">
      <SettingsHead title={c.pageTitle} intro={c.pageIntro} />
      <SettingsSaveBar
        dirty={dirty}
        problem={problem}
        saving={saving}
        onSave={() => void onSave()}
        onDiscard={onDiscard}
      />
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-notice" />
      )}

      <SettingsCard title={c.whenTitle}>
        <Tick
          id="hub-agent-enabled"
          label={c.isOn}
          checked={values.enabled}
          onChange={on => set("enabled", on)}
        />
        {!values.enabled && (
          <p className="m-0 bg-background-secondary px-4 py-3 text-sm" data-testid="hub-agent-off">
            {c.offNote}
          </p>
        )}
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <Select
            id="hub-agent-weekday"
            labelText={c.day}
            value={String(values.weekday)}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              set("weekday", Number(e.target.value))
            }
          >
            {c.days.map((day, i) => (
              <SelectItem key={day} value={String(i)} text={day} />
            ))}
          </Select>
          <Select
            id="hub-agent-hourIst"
            labelText={c.hour}
            value={String(values.hourIst)}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              set("hourIst", Number(e.target.value))
            }
          >
            {Array.from({ length: 24 }, (_, h) => (
              <SelectItem key={h} value={String(h)} text={`${String(h).padStart(2, "0")}:00`} />
            ))}
          </Select>
          <NumberField
            name="monthlyUsd"
            label={c.monthlyMost}
            hint={c.runCap(usd((values.monthlyUsd || 0) / 4))}
            values={values}
            set={set}
          />
        </div>
        {values.dailyNotes !== undefined && (
          <div className="flex flex-col gap-1">
            <Tick
              id="hub-agent-dailyNotes"
              label={c.dailyNotesToo}
              checked={values.dailyNotes}
              onChange={on => set("dailyNotes", on)}
            />
            <p className="m-0 max-w-[640px] text-xs text-typography-700">
              {c.dailyNotesNote(usd((values.monthlyUsd || 0) / 20))}
            </p>
          </div>
        )}
        <RunNow waitForSave={dirty} />
      </SettingsCard>

      {values.minPerDay !== undefined && (
        <SettingsCard title={c.howMuchTitle} testId="hub-agent-how-much">
          <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
            <LeastAndMost
              title={c.perDay}
              note={c.perDayNote}
              least="minPerDay"
              most="maxPerDay"
              values={values}
              set={set}
            />
            <LeastAndMost
              title={c.perOpportunity}
              note={c.perOpportunityNote}
              least="questionsMin"
              most="questionsMax"
              values={values}
              set={set}
            />
          </div>
        </SettingsCard>
      )}

      <SettingsCard title={c.readsTitle}>
        <div className="flex flex-wrap gap-x-10 gap-y-5">
          {SOURCE_GROUPS.map(g => (
            <fieldset
              key={g.name}
              className="m-0 flex min-w-0 flex-[1_1_300px] flex-col gap-2 border-0 p-0"
            >
              <legend className="pb-2 text-sm font-semibold">{g.name}</legend>
              {g.sources.map(k => (
                <Tick
                  key={k}
                  id={`hub-agent-source-${k}`}
                  label={c.sources[k]}
                  checked={values.sources[k] ?? true}
                  onChange={on => set("sources", { ...values.sources, [k]: on })}
                />
              ))}
            </fieldset>
          ))}
        </div>
        <div className="flex flex-col gap-1 border-0 border-t border-solid border-border-light pt-4">
          <Tick
            id="hub-research-web-search"
            label={c.interviewsWeb}
            checked={switches.researchWebSearch}
            onChange={on => setSwitch("researchWebSearch", on)}
          />
          <p className="m-0 max-w-[640px] text-xs text-typography-700">{c.interviewsWebNote}</p>
        </div>
      </SettingsCard>

      {view && (
        <SettingsCard title={c.modelsTitle} testId="hub-models-settings">
          <ModelFields
            view={view}
            draft={models}
            onChange={(role, model) => {
              setNotice(null);
              setModelEdits(prev => ({ ...prev, [role]: model }));
            }}
          />
        </SettingsCard>
      )}

      <Advanced values={values} set={set} mixIsWrong={total !== 100}>
        <SubHead>{c.messagesTitle}</SubHead>
        <div className="flex flex-col gap-1">
          <Tick
            id="hub-composer-agent"
            label={c.readsEach}
            checked={switches.composerAgent}
            onChange={on => setSwitch("composerAgent", on)}
          />
          <p className="m-0 max-w-[640px] text-xs text-typography-700">{c.readsEachNote}</p>
        </div>
      </Advanced>

      <Runs />
    </div>
  );
};

const SubHead: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h4 className="m-0 text-base font-semibold">{children}</h4>
);

/** What most people never need, closed until opened; a wrong mix opens it, so Save is never stuck. */
const Advanced: React.FC<{
  values: Values;
  set: Set;
  mixIsWrong: boolean;
  children: React.ReactNode;
}> = ({ values, set, mixIsWrong, children }) => {
  const [opened, setOpened] = useState(false);
  const cards = values.candidateCards !== undefined;
  const open = opened || (cards && mixIsWrong);
  const num = (name: keyof Values, label: string, hint?: string) => (
    <NumberField key={name} name={name} label={label} hint={hint} values={values} set={set} />
  );
  const moves = Object.entries(values.themeBuckets ?? {});
  return (
    <SettingsCard
      title={c.advanced}
      about={c.advancedAbout}
      testId="hub-agent-advanced"
      aside={
        <Button
          kind="tertiary"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpened(!open)}
          data-testid="hub-agent-advanced-toggle"
        >
          {open ? c.hide : c.show}
        </Button>
      }
    >
      {open && (
        <div className="flex flex-col gap-5">
          <SubHead>{c.eachRunTitle}</SubHead>
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {num("maxDrafts", c.proposalsARun)}
            {cards && num("candidatesPerRun", c.shortCards)}
            {num("explorationOneIn", c.tryNew, c.explorationNone)}
            {num("questionDays", c.questionsWait)}
          </div>
          {cards && (
            <>
              {!values.candidateCards && (
                <p className="m-0 bg-background-secondary px-4 py-3 text-sm">{c.cardsOffNote}</p>
              )}
              <SubHead>{c.mixTitle}</SubHead>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {num("bucketLane", c.fits)}
                {num("bucketEmerging", c.supported)}
                {num("bucketWildcard", c.unusual)}
              </div>
              {mixIsWrong && (
                <span role="alert" className="text-sm text-destructive-600">
                  {c.mixSum(splitTotal(values))}
                </span>
              )}
              <Tick
                id="hub-agent-laneHypotheses"
                label={c.undecidedBets}
                checked={!!values.laneHypotheses}
                onChange={on => set("laneHypotheses", on)}
              />
              <SubHead>{c.newStrategyTitle}</SubHead>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {num("promotionAccepts", c.acceptedFirst)}
                {num("promotionSources", c.kindsOfSource)}
                {num("strategyAskAgainWeeks", c.weeksAgain)}
                {num("laneSilentWeeks", c.weeksQuiet)}
              </div>
              <SubHead>{c.weightsHead}</SubHead>
              <p className="m-0 max-w-[640px] text-xs text-typography-700">{c.weightsNote}</p>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {/* "Code and docs" never counts when ranking, so it has no weight to set. */}
                {SOURCE_GROUPS.flatMap(g => g.sources)
                  .filter(k => k !== "codebase" && (values.sources[k] ?? true))
                  .map(k => {
                    const weight = values.sourceWeights?.[k] ?? 1;
                    return (
                      <TextInput
                        key={k}
                        id={`hub-agent-weight-${k}`}
                        labelText={hubAgentCopy.draft.sourceKinds[k] ?? c.sources[k]}
                        type="number"
                        min={0}
                        max={3}
                        step={0.25}
                        value={String(weight)}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          set("sourceWeights", {
                            ...values.sourceWeights,
                            [k]: Number(e.target.value),
                          })
                        }
                      />
                    );
                  })}
              </div>
              {moves.length > 0 && (
                <>
                  <SubHead>{c.movesTitle}</SubHead>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {moves.map(([theme, to]) => (
                      <li key={theme} className="flex items-center gap-3 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          {hubAgentCopy.draft.subject(theme)}
                        </span>
                        <span className="text-xs text-typography-700">{c.movedTo[to] ?? to}</span>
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
                </>
              )}
            </>
          )}
          {children}
        </div>
      )}
    </SettingsCard>
  );
};

/** Run now, with what is saved: edits on the page are saved first. */
const RunNow: React.FC<{ waitForSave: boolean }> = ({ waitForSave }) => {
  const { data } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  const [runNow, starting] = useRunHubAgentNowMutation();
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          kind="tertiary"
          size="sm"
          data-testid="hub-agent-run-now"
          disabled={waitForSave || starting.isLoading || !!data?.running}
          onClick={() =>
            void runNow()
              .unwrap()
              .then(run =>
                setNotice(
                  run && run.status !== "running"
                    ? { kind: "info", text: runResult(run, 0) }
                    : { kind: "success", text: c.startedBelow },
                ),
              )
              .catch(e => setNotice({ kind: "error", text: hubErrorMessage(e, c.runFailed) }))
          }
        >
          {starting.isLoading ? c.starting : c.runNow}
        </Button>
        <span className="text-sm text-typography-700">
          {waitForSave ? c.saveFirst : data?.running ? r.status.running : c.resultBelow}
        </span>
      </div>
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-run-notice" />
      )}
    </>
  );
};

const Runs: React.FC = () => {
  const { data, isLoading } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  return (
    <SettingsCard
      title={c.recentRuns}
      about={
        data
          ? c.spent(usd(data.monthSpentUsd), usd(data.monthlyUsd), data.openDrafts, data.queueMax)
          : undefined
      }
      testId="hub-agent-runs"
    >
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
                        : run.trigger === "daily_min"
                          ? c.dailyMin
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
    </SettingsCard>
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
        <Link to={hubPath.settings("agent")} className="text-sm text-primary-500">
          {r.back}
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
