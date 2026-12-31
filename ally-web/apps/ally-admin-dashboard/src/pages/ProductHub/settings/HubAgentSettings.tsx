import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Button, Combobox, Field, Select, Switch } from "@ally-ui-mono/design-system";
import {
  hubErrorMessage,
  type HubModelRole,
  type HubSettings,
  useUpdateHubGeneralMutation,
  useUpdateHubModelsMutation,
} from "@api/productHub";
import {
  type HubAgentSettings as Values,
  type HubAgentSource,
  useGetHubAgentRunsQuery,
  useRunHubAgentNowMutation,
  useUpdateHubAgentSettingsMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy, hubModelsCopy, settingsBarCopy } from "../copy";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import {
  AGENT_BOUNDS,
  agentChanges,
  agentProblems,
  hourOf,
  NUMBER_NAMES,
  type NumberKey,
} from "./agent.rules";
import { GettingBetterBlock, LearnedBlock, OverruledBlock } from "./AgentLearning";
import { lastRunAt, runResult, usd } from "./AgentRuns";
import {
  gradesItself,
  MODEL_ROLES,
  ModelFields,
  type ModelsDraft,
  savedModels,
} from "./ModelFields";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";
import { AgentHistoryPanel } from "./SettingsHistory";
import {
  Hint,
  LeastAndMost,
  NumberInput,
  SettingsBlock,
  SettingsHead,
  SettingsPage,
  SettingsSaveBar,
  SubHead,
  Tick,
} from "./SettingsParts";

const c = hubAgentCopy.settings;

const SOURCE_GROUPS: { name: string; sources: HubAgentSource[] }[] = [
  { name: c.groups.people, sources: ["notes", "draft_answers", "hub_questions", "issue_reports"] },
  {
    name: c.groups.tools,
    sources: [
      "pm_agent",
      "bug_hunter",
      "ux_signals",
      "quality_judges",
      "org_usage",
      "analytics",
      "ai_costs",
      "unused_code",
    ],
  },
  {
    name: c.groups.plans,
    sources: [
      "strategy_questions",
      "shipped",
      "roadmap_ideas",
      "codebase",
      "context_library",
      "web",
      "watch_list",
    ],
  },
];
const SOURCES = SOURCE_GROUPS.flatMap(g => g.sources);

/** A value on the page, and what is saved: the same thing, however it is written. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Only the edits that still differ from what is saved. */
const changedOnly = <T extends object>(edits: Partial<T>, saved: Partial<T>): Partial<T> =>
  Object.fromEntries(
    Object.entries(edits).filter(([k, v]) => !same(v, saved[k as keyof T])),
  ) as Partial<T>;
const any = (patch: object) => Object.keys(patch).length > 0;

/** The switches this page holds that aren't the agent's own: Home's and the interviews'. */
type Switches = {
  researchWebSearch: boolean;
  composerAgent: boolean;
  composerReportsBugs: boolean;
};

/** Where this month's money went, whichever way it is limited. */
const MonthSoFar: React.FC = () => {
  const { data } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  return data?.agents ? (
    <Hint>
      {c.when.soFar(usd(data.agents.hub), usd(data.agents.strategy), usd(data.agents.pm))}
    </Hint>
  ) : null;
};

const GRID = "grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3";

/**
 * Settings › Agent (12-25, canvas): the strip says whether it is on and what it did last; closed
 * blocks hold how many it proposes, when it runs, what it reads, and its models and fine-tuning.
 * One save for the page. Only whoever looks after this tab gets here; ally-be refuses anyone else.
 */
export const HubAgentSettings: React.FC<{ settings: HubSettings }> = ({ settings }) => {
  const { hubAgent: saved, models: view, general } = settings;
  // Only what was changed here: a save, or someone else's, settles the rest by itself.
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [modelEdits, setModelEdits] = useState<Partial<ModelsDraft>>({});
  const [switchEdits, setSwitchEdits] = useState<Partial<Switches>>({});
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [history, setHistory] = useState(false);
  const [saveAgent] = useUpdateHubAgentSettingsMutation();
  const [saveModels] = useUpdateHubModelsMutation();
  const [saveGeneral] = useUpdateHubGeneralMutation();
  const [saving, setSaving] = useState(false);
  if (!saved) return null; // Their tab was just taken off them: the next read sends them on.

  const values: Values = { ...saved, ...edits };
  const set = (patch: Partial<Values>) => {
    setNotice(null);
    setEdits(prev => ({ ...prev, ...patch }));
  };
  const modelsSaved = savedModels(view ?? undefined);
  const models: ModelsDraft = { ...modelsSaved, ...modelEdits };
  const switchesSaved: Switches = {
    researchWebSearch: general?.researchWebSearch !== false,
    composerAgent: !!general?.composerAgent,
    composerReportsBugs: !!general?.composerReportsBugs,
  };
  const switches: Switches = { ...switchesSaved, ...switchEdits };
  const setSwitch = (k: keyof Switches, on: boolean) => {
    setNotice(null);
    setSwitchEdits(prev => ({ ...prev, [k]: on }));
  };
  const modelLabel = (model: string) => view?.choices.find(x => x.model === model)?.label ?? model;

  const agentPatch = changedOnly<Values>(edits, saved);
  const modelPatch = changedOnly<ModelsDraft>(modelEdits, modelsSaved);
  const switchPatch = changedOnly<Switches>(switchEdits, switchesSaved);
  const changes = agentChanges(
    { ...saved, ...modelsSaved, ...switchesSaved },
    { ...agentPatch, ...modelPatch, ...switchPatch },
    modelLabel,
  ).map(x => settingsBarCopy.change(x.name, x.was, x.now));
  const dirty = any(agentPatch) || any(modelPatch) || any(switchPatch);
  const problems = [
    ...(any(agentPatch) ? agentProblems(values) : []),
    ...(any(modelPatch) && view && gradesItself(view, models) ? [hubModelsCopy.sameModel] : []),
  ];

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

  const num = (name: NumberKey, label: string = NUMBER_NAMES[name], hint?: string) => (
    <NumberInput
      key={name}
      id={`hub-agent-${name}`}
      label={label}
      hint={hint}
      min={AGENT_BOUNDS[name][0]}
      max={AGENT_BOUNDS[name][1]}
      value={values[name] ?? 0}
      onChange={v => set({ [name]: v })}
    />
  );
  // Short cards first: the agent waits for a pick instead of writing up its own.
  const cardsFirst = values.autoDraft === false;
  const hour = hourOf(values.hourIst);
  const month = values.sharedMonthlyUsd || values.monthlyUsd || 0;
  const daily = (values.minPerDay ?? 0) > 0 || values.dailyNotes;
  const read = SOURCES.filter(k => values.sources[k] ?? true).length;
  const picked = MODEL_ROLES.filter(role => models[role]).length;
  const moves = Object.entries(values.themeBuckets ?? {});

  return (
    <SettingsPage testId="hub-agent-settings">
      <SettingsHead title={c.pageTitle} intro={c.pageIntro} onHistory={() => setHistory(true)} />
      <SettingsSaveBar
        changes={changes}
        problems={problems}
        saving={saving}
        onSave={() => void onSave()}
        onDiscard={onDiscard}
      />
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-notice" />
      )}
      <Strip on={values.enabled} onSwitch={enabled => set({ enabled })} unsaved={dirty} />

      <SettingsBlock
        title={c.many.title}
        summary={c.many.summary(values.minPerDay || 0, values.maxPerDay || 0)}
        testId="hub-block-many"
      >
        <LeastAndMost legend={c.many.legend} note={c.many.note}>
          {num("minPerDay", c.atLeast)}
          {num("maxPerDay", c.atMost)}
        </LeastAndMost>
        <div className="flex flex-col gap-3">
          <SubHead>{c.many.before}</SubHead>
          <div className={GRID}>
            {num("evidenceMinSignals")}
            {num("evidenceMinPersonNotes")}
            {num("queueMax")}
          </div>
          <Hint>{c.many.plans}</Hint>
        </div>
        {values.questionsPerDay !== undefined && (
          <div className="flex flex-col gap-3">
            <SubHead>{c.many.asks}</SubHead>
            <div className={GRID}>{num("questionsPerDay")}</div>
            <Hint>{c.many.asksNote}</Hint>
          </div>
        )}
        <Tick
          id="hub-agent-cards"
          label={c.many.cards}
          note={cardsFirst ? c.many.cardsOn : c.many.cardsOff}
          checked={cardsFirst}
          onChange={on => set({ autoDraft: !on, ...(on ? { candidateCards: true } : {}) })}
        />
        {/* The agent only asks its own questions about an idea someone picked from a card. */}
        {cardsFirst && <div className="max-w-[420px]">{num("questionDays")}</div>}
      </SettingsBlock>

      <SettingsBlock
        title={c.when.title}
        summary={
          daily
            ? c.when.summary(hour, month)
            : c.when.summaryWeekly(c.when.days[values.weekday], hour, month)
        }
        testId="hub-block-when"
      >
        <div className="flex flex-col gap-3">
          <SubHead>{c.when.legend}</SubHead>
          <div className={GRID}>
            <Field label={daily ? c.when.hour : c.when.hourWeekly}>
              <Combobox
                value={String(values.hourIst)}
                onValueChange={value => set({ hourIst: Number(value) })}
                options={Array.from({ length: 24 }, (_, h) => ({
                  value: String(h),
                  label: hourOf(h),
                }))}
              />
            </Field>
            <Field label={c.when.day}>
              <Select
                value={String(values.weekday)}
                onValueChange={value => set({ weekday: Number(value) })}
                options={c.when.days.map((day, i) => ({ value: String(i), label: day }))}
              />
            </Field>
            {values.sharedMonthlyUsd === undefined && num("monthlyUsd")}
          </div>
          {/* On everywhere today: the tick is only there to put it back. */}
          {saved.dailyNotes === false ? (
            <Tick
              id="hub-agent-dailyNotes"
              label={c.when.dailyNotes}
              checked={!!values.dailyNotes}
              onChange={dailyNotes => set({ dailyNotes })}
            />
          ) : (
            <Hint>{c.when.otherDays}</Hint>
          )}
        </div>
        {values.sharedMonthlyUsd !== undefined && (
          <div className="flex flex-col gap-3" data-testid="hub-agent-money">
            <SubHead>{c.when.money}</SubHead>
            <div className={GRID}>
              {num("sharedMonthlyUsd")}
              {/* One total replaces the agent's own limit. */}
              {!values.sharedMonthlyUsd && num("monthlyUsd")}
            </div>
            <Hint>{values.sharedMonthlyUsd ? c.when.togetherOn : c.when.togetherOff}</Hint>
            <MonthSoFar />
          </div>
        )}
        <div className="flex flex-col gap-3">
          <SubHead>{c.when.home}</SubHead>
          <Tick
            id="hub-composer-agent"
            label={c.when.readsEach}
            note={c.when.readsEachNote}
            checked={switches.composerAgent}
            onChange={on => setSwitch("composerAgent", on)}
          />
          <Tick
            id="hub-research-web-search"
            label={c.when.web}
            note={c.when.webNote}
            checked={switches.researchWebSearch}
            onChange={on => setSwitch("researchWebSearch", on)}
          />
          <Tick
            id="hub-composer-reports-bugs"
            label={c.when.bugs}
            note={c.when.bugsNote}
            checked={switches.composerReportsBugs}
            onChange={on => setSwitch("composerReportsBugs", on)}
          />
        </div>
      </SettingsBlock>

      <SettingsBlock
        title={c.reads.title}
        summary={c.reads.summary(read, SOURCES.length)}
        testId="hub-block-reads"
      >
        <div className="flex flex-wrap gap-x-10 gap-y-5">
          {SOURCE_GROUPS.map(g => (
            <fieldset
              key={g.name}
              className="m-0 flex min-w-0 flex-[1_1_280px] flex-col gap-2 border-0 p-0"
            >
              <legend className="pb-2 text-base font-semibold">{g.name}</legend>
              {g.sources.map(k => (
                <Tick
                  key={k}
                  id={`hub-agent-source-${k}`}
                  label={c.sources[k]}
                  checked={values.sources[k] ?? true}
                  onChange={on => set({ sources: { ...values.sources, [k]: on } })}
                />
              ))}
            </fieldset>
          ))}
        </div>
        <Hint>{c.reads.note}</Hint>
        {values.runsPmJobs !== undefined && (
          <Tick
            id="hub-agent-runsPmJobs"
            label={c.pmJobs.tick}
            note={c.pmJobs.note}
            checked={values.runsPmJobs}
            onChange={runsPmJobs => set({ runsPmJobs })}
          />
        )}
      </SettingsBlock>

      <SettingsBlock
        title={c.fine.title}
        summary={picked ? c.fine.picked(picked) : c.fine.defaults}
        testId="hub-block-fine"
      >
        {view && (
          <div className="flex flex-col gap-3">
            <SubHead>{c.fine.models}</SubHead>
            <ModelFields
              view={view}
              draft={models}
              onChange={(role, model) => {
                setNotice(null);
                setModelEdits(prev => ({ ...prev, [role]: model }));
              }}
            />
          </div>
        )}
        <div className="flex flex-col gap-3">
          <SubHead>{c.fine.mix}</SubHead>
          <div className={GRID}>
            {num("bucketLane")}
            {num("bucketEmerging")}
            {num("bucketWildcard")}
            {num("candidatesPerRun")}
            {num("explorationOneIn", undefined, c.fine.tryNewNone)}
          </div>
          <Tick
            id="hub-agent-laneHypotheses"
            label={c.fine.undecidedBets}
            checked={!!values.laneHypotheses}
            onChange={laneHypotheses => set({ laneHypotheses })}
          />
        </div>
        <div className="flex flex-col gap-3">
          <SubHead>{c.fine.newStrategy}</SubHead>
          <div className={GRID}>
            {num("promotionAccepts")}
            {num("promotionSources")}
            {num("strategyAskAgainWeeks")}
            {num("laneSilentWeeks")}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <SubHead>{c.fine.weights}</SubHead>
          <Hint>{c.fine.weightsNote}</Hint>
          <div className={GRID}>
            {/* These never count when ranking, so they have no weight to set. */}
            {SOURCES.filter(
              k => !["codebase", "context_library"].includes(k) && (values.sources[k] ?? true),
            ).map(k => (
              <NumberInput
                key={k}
                id={`hub-agent-weight-${k}`}
                label={c.sources[k]}
                max={3}
                step={0.25}
                value={values.sourceWeights?.[k] ?? 1}
                onChange={v => set({ sourceWeights: { ...values.sourceWeights, [k]: v } })}
              />
            ))}
          </div>
        </div>
        {moves.length > 0 && (
          <div className="flex flex-col gap-2">
            <SubHead>{c.fine.moves}</SubHead>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {moves.map(([theme, to]) => (
                <li key={theme} className="flex items-center gap-3 text-base">
                  <span className="min-w-0 flex-1 truncate">
                    {hubAgentCopy.draft.subject(theme)}
                  </span>
                  <span className="shrink-0 text-sm text-typography-700">
                    {c.fine.movedTo[to] ?? to}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const next = { ...values.themeBuckets };
                      delete next[theme];
                      set({ themeBuckets: next });
                    }}
                  >
                    {c.fine.undoMove}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </SettingsBlock>

      <LearnedBlock use={!!values.useLessons} onUse={useLessons => set({ useLessons })} />
      <GettingBetterBlock />
      <OverruledBlock />

      {history && <AgentHistoryPanel modelLabel={modelLabel} onClose={() => setHistory(false)} />}
    </SettingsPage>
  );
};

/** Whether the agent is on, its last run and this month's spend, with Run now and All runs. */
const Strip: React.FC<{
  on: boolean;
  onSwitch: (on: boolean) => void;
  /** Edits on the page: a run uses what is saved, so it waits. */
  unsaved: boolean;
}> = ({ on, onSwitch, unsaved }) => {
  const { data } = useGetHubAgentRunsQuery(undefined, hubWatch(true, 30_000));
  const [runNow, starting] = useRunHubAgentNowMutation();
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const last = data?.runs[0];
  const ran = !data
    ? ""
    : data.running
      ? c.runningNow
      : !last
        ? c.neverRan
        : last.status === "finished"
          ? c.lastRun(lastRunAt(last.startedAt))
          : c.lastRunNote(
              lastRunAt(last.startedAt),
              runResult(last, 0).replace(/^[A-Z]/, l => l.toLowerCase()),
            );
  return (
    <>
      <section
        aria-label={c.enabledName}
        data-testid="hub-agent-strip"
        className="flex flex-wrap items-center gap-x-6 gap-y-3 border border-solid border-border-medium bg-white px-4 py-3"
      >
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <Switch label={on ? c.isOn : c.isOff} checked={on} onCheckedChange={onSwitch} />
          {data && (
            <span className="text-sm text-typography-700">
              {ran} {c.spent(usd(data.monthSpentUsd), String(data.monthlyUsd))}
            </span>
          )}
          {unsaved && <span className="text-sm text-typography-700">{c.saveFirst}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <Button
            variant="secondary"
            size="md"
            data-testid="hub-agent-run-now"
            disabled={unsaved || starting.isLoading || !!data?.running}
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
                .catch(e => setNotice({ kind: "error", text: hubErrorMessage(e, c.runFailed) }))
            }
          >
            {starting.isLoading ? c.starting : c.runNow}
          </Button>
          <Link to={hubPath.hubAgentRuns()} className="text-base text-primary-600 underline">
            {c.allRuns}
          </Link>
        </div>
      </section>
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-agent-run-notice" />
      )}
    </>
  );
};
