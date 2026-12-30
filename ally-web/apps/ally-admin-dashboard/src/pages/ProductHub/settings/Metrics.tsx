import React, { useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Combobox,
  DateField,
  Dialog,
  Field,
  InlineMessage,
  Input,
  Table,
  Textarea,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubMetric,
  type HubMetricReading,
  type HubMetrics,
  useAddHubMetricMutation,
  useChangeHubMetricMutation,
  useGetHubMetricsQuery,
  useMeasureHubMetricMutation,
  useRemoveHubMetricMutation,
} from "@api/productHubShelf";

import { HubQueryState, hubWatch } from "../hubLive";
import { Hint, SettingsBlock, SettingsHead, SettingsPage, SubHead } from "./SettingsParts";
import { metricsCopy as c } from "../shelf/copy";
import { PickOne } from "../shelf/PickOne";
import { dayLabel, today, withUnit } from "../shelf/prdWords";

const f = c.form;
const r = c.reads;
const g = c.goal;
/** A month and a half: a monthly number that is late. */
const STALE_DAYS = 45;
/** Kept by hand, and nobody has measured it lately. */
const isStale = (m: HubMetric) =>
  !m.reading &&
  !!m.measuredOn &&
  Date.parse(today()) - Date.parse(m.measuredOn) > STALE_DAYS * 86_400_000;

type Open =
  | { what: "add" }
  | { what: "edit" | "value" | "remove"; metric: HubMetric; last: boolean }
  | null;

/** A dialog with one save: a refusal is said in it, and what was typed stays. */
export const SaveDialog: React.FC<{
  title: string;
  go?: string;
  going?: string;
  danger?: boolean;
  ready: boolean;
  done: string;
  save: () => Promise<unknown>;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, go = f.save, going = f.saving, danger, ready, done, save, onClose, children }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await save();
      toast.success(done);
      onClose();
    } catch (e) {
      setProblem(hubErrorMessage(e, f.failed));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title={title}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {f.cancel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            disabled={!ready}
            loading={busy}
            onClick={() => void run()}
          >
            {busy ? going : go}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {children}
        {problem && <InlineMessage tone="danger">{problem}</InlineMessage>}
      </div>
    </Dialog>
  );
};

/** What was typed as a number; undefined while it isn't one. */
const numberOf = (v: string) => {
  const n = Number(v);
  return v.trim() && Number.isFinite(n) ? n : undefined;
};

const ValueFields: React.FC<{
  label: string;
  hint?: string;
  value: string;
  day: string;
  /** The first value may wait; its date shows once there is one. */
  optional?: boolean;
  onValue: (v: string) => void;
  onDay: (v: string) => void;
}> = ({ label, hint, value, day, optional, onValue, onDay }) => (
  <>
    <Field label={label} hint={hint}>
      <Input type="number" step="any" value={value} onChange={e => onValue(e.target.value)} />
    </Field>
    {(!optional || value.trim()) && (
      <Field label={f.day} hint={optional ? undefined : f.sameDay}>
        <DateField value={day} max={today()} locale="en-GB" onValueChange={onDay} />
      </Field>
    )}
  </>
);

type ReadingKey = HubMetricReading["key"];
const RULE = ["people", "share", "weeks", "of"] as const;
const NUMBERS = Object.entries(r.options).map(([value, label]) => ({ value, label }));

/** Which number Ally reads, and for organisations when one counts. Undefined while incomplete. */
const useReading = (saved?: HubMetricReading | null) => {
  const [byAlly, setByAlly] = useState(!!saved);
  const [key, setKey] = useState<ReadingKey>(saved?.key ?? "active_orgs");
  const [rule, setRule] = useState<Record<string, string>>(
    Object.fromEntries(RULE.map(k => [k, saved?.[k] === undefined ? "" : String(saved[k])])),
  );
  const whole = (v: string) => {
    const n = numberOf(v);
    return n !== undefined && Number.isInteger(n) && n >= 0 ? n : undefined;
  };
  const numbers = RULE.map(k => [k, whole(rule[k])] as const);
  const reading: HubMetricReading | null | undefined = !byAlly
    ? null
    : key !== "active_orgs"
      ? { key }
      : numbers.every(([, v]) => v !== undefined)
        ? ({ key, ...Object.fromEntries(numbers) } as HubMetricReading)
        : undefined;
  const same = (a?: HubMetricReading | null) =>
    a ? [a.key, ...RULE.map(k => a[k] ?? "")].join() : "";
  return {
    reading,
    changed: reading !== undefined && same(reading) !== same(saved),
    fields: (
      <>
        <PickOne
          label={r.who}
          value={byAlly ? "ally" : "me"}
          onValueChange={v => setByAlly(v === "ally")}
          options={[
            { value: "me", label: r.me },
            { value: "ally", label: r.ally },
          ]}
        />
        {byAlly && (
          <PickOne
            label={r.which}
            value={key}
            onValueChange={v => setKey(v as ReadingKey)}
            options={NUMBERS}
          />
        )}
        {byAlly && key === "active_orgs" && (
          <>
            <Hint>{r.ruleTitle}</Hint>
            {RULE.map(k => (
              <Field key={k} label={r[k]} required>
                <Input
                  type="number"
                  min={k === "share" ? 0 : 1}
                  step={1}
                  value={rule[k]}
                  onChange={e => setRule(was => ({ ...was, [k]: e.target.value }))}
                />
              </Field>
            ))}
          </>
        )}
        {byAlly && reading && <Hint>{r.says(reading)}</Hint>}
      </>
    ),
  };
};

/** Add a metric (its first value with it), or change what one says. */
const MetricDialog: React.FC<{
  metric?: HubMetric;
  goals: HubMetrics["goals"];
  onClose: () => void;
}> = ({ metric, goals, onClose }) => {
  const [name, setName] = useState(metric?.name ?? "");
  const [unit, setUnit] = useState(metric?.unit ?? "");
  const [direction, setDirection] = useState<string>(metric?.direction ?? "up");
  const [how, setHow] = useState(metric?.how ?? "");
  // One that has left the strategy is not on offer, so it starts empty.
  const [goalId, setGoalId] = useState(
    goals.some(x => x.id === metric?.goalId) ? (metric?.goalId ?? "") : "",
  );
  const [value, setValue] = useState("");
  const [day, setDay] = useState(today());
  const [add] = useAddHubMetricMutation();
  const [change] = useChangeHubMetricMutation();
  const body = {
    name: name.trim(),
    unit: unit.trim(),
    direction: direction === "down" ? ("down" as const) : ("up" as const),
    how: how.trim(),
    // Sent only when picked: sending it says the strategy was looked at.
    ...(goalId !== (metric?.goalId ?? "") ? { goalId: goalId || null } : {}),
  };
  const first = numberOf(value);
  const { reading, changed, fields } = useReading(metric?.reading);
  return (
    <SaveDialog
      title={metric ? f.editTitle : f.addTitle}
      ready={!!body.name && !!day && reading !== undefined}
      done={metric ? c.saved : c.added}
      save={() =>
        metric
          ? change({ id: metric.id, ...body, ...(changed ? { reading } : {}) }).unwrap()
          : add({
              ...body,
              ...(reading
                ? { reading }
                : first === undefined
                  ? {}
                  : { value: first, measuredOn: day }),
            }).unwrap()
      }
      onClose={onClose}
    >
      <Field label={f.name} required>
        <Input value={name} maxLength={120} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label={f.unit} hint={f.unitHint}>
        <Input value={unit} maxLength={40} onChange={e => setUnit(e.target.value)} />
      </Field>
      <PickOne
        label={f.direction}
        value={direction}
        onValueChange={setDirection}
        options={[
          { value: "up", label: c.up },
          { value: "down", label: c.down },
        ]}
      />
      {goals.length > 0 && (
        <Field label={g.title}>
          <Combobox
            options={[
              { value: "", label: g.none },
              ...goals.map(x => ({ value: x.id, label: `${x.section}: ${x.statement}` })),
            ]}
            value={goalId}
            placeholder={g.pick}
            onValueChange={setGoalId}
          />
        </Field>
      )}
      {fields}
      {/* Ally says itself how it counts. */}
      {!reading && (
        <Field label={f.how} hint={f.howHint}>
          <Textarea rows={3} value={how} maxLength={600} onChange={e => setHow(e.target.value)} />
        </Field>
      )}
      {metric && changed && metric.values.length > 0 && (
        <InlineMessage tone="info">{r.same}</InlineMessage>
      )}
      {!metric && !reading && reading !== undefined && (
        <ValueFields
          optional
          label={f.value}
          hint={f.valueHint}
          value={value}
          day={day}
          onValue={setValue}
          onDay={setDay}
        />
      )}
    </SaveDialog>
  );
};

const ValueDialog: React.FC<{ metric: HubMetric; onClose: () => void }> = ({ metric, onClose }) => {
  const [value, setValue] = useState("");
  const [day, setDay] = useState(today());
  const [measure] = useMeasureHubMetricMutation();
  const n = numberOf(value);
  return (
    <SaveDialog
      title={f.valueTitle(metric.name)}
      ready={n !== undefined && !!day}
      done={c.saved}
      save={() => measure({ id: metric.id, value: n!, measuredOn: day }).unwrap()}
      onClose={onClose}
    >
      <ValueFields
        label={f.newValue}
        hint={metric.unit || undefined}
        value={value}
        day={day}
        onValue={setValue}
        onDay={setDay}
      />
    </SaveDialog>
  );
};

const RemoveDialog: React.FC<{ metric: HubMetric; last: boolean; onClose: () => void }> = ({
  metric,
  last,
  onClose,
}) => {
  const [remove] = useRemoveHubMetricMutation();
  return (
    <SaveDialog
      danger
      ready
      title={c.removeTitle}
      go={c.removeGo}
      going={c.removing}
      done={c.removed}
      save={() => remove(metric.id).unwrap()}
      onClose={onClose}
    >
      <p className="m-0 text-sm text-typography-900">{c.removeBody(metric.name)}</p>
      {last && <InlineMessage tone="warning">{c.removeLast}</InlineMessage>}
    </SaveDialog>
  );
};

/** What it measures, and whether the strategy still says so. */
const GoalPart: React.FC<{ metric: HubMetric }> = ({ metric: m }) => {
  const [change, { isLoading }] = useChangeHubMetricMutation();
  const goal = m.goal;
  if (!goal) return null;
  const keep = async () => {
    try {
      await change({ id: m.id, goalId: m.goalId }).unwrap();
      toast.success(g.kept);
    } catch (e) {
      toast.error(hubErrorMessage(e, f.failed));
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <SubHead>{g.title}</SubHead>
      {goal.changed === null && <Hint>{goal.statement}</Hint>}
      {goal.changed && (
        <InlineMessage tone="warning">
          <div className="flex flex-col items-start gap-2">
            <span>{goal.changed === "changed" ? g.changed : g.removed}</span>
            {goal.was && (
              <span>
                <strong>{g.was}:</strong> {goal.was}
              </span>
            )}
            {goal.changed === "changed" && (
              <>
                <span>
                  <strong>{g.now}:</strong> {goal.statement}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={isLoading}
                  onClick={() => void keep()}
                >
                  {g.keep}
                </Button>
              </>
            )}
          </div>
        </InlineMessage>
      )}
    </div>
  );
};

const MetricBlock: React.FC<{
  metric: HubMetric;
  canEdit: boolean;
  onOpen: (what: "edit" | "value" | "remove") => void;
}> = ({ metric: m, canEdit, onOpen }) => {
  const now =
    m.value === null ? c.noValue : c.on(withUnit(m.value, m.unit), dayLabel(m.measuredOn));
  return (
    <SettingsBlock
      testId="hub-metric"
      title={m.name}
      summary={[
        now,
        m.direction === "up" ? c.up : c.down,
        ...(m.goal?.changed ? [g.flag] : []),
        ...(isStale(m) ? [c.stale.flag] : []),
      ].join(" · ")}
    >
      <GoalPart metric={m} />
      <div className="flex flex-col gap-1">
        <SubHead>{c.how}</SubHead>
        {(m.how || !m.reading) && <Hint>{m.how || c.noHow}</Hint>}
        {m.reading && (
          <Hint>
            {r.weekly} {r.says(m.reading)}
          </Hint>
        )}
        {m.readProblem && (
          <InlineMessage tone={m.readProblem === "failed" ? "warning" : "info"}>
            {m.readProblem === "failed" ? r.failed : r.tooFew}
          </InlineMessage>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <SubHead>{c.history}</SubHead>
        {isStale(m) && (
          <InlineMessage tone="info">{c.stale.says(dayLabel(m.measuredOn))}</InlineMessage>
        )}
        <Table
          caption={`${c.history}: ${m.name}`}
          columns={[
            { key: "day", header: c.columns.day, render: v => dayLabel(v.measuredOn) },
            {
              key: "value",
              header: c.columns.value,
              align: "right",
              render: v => withUnit(v.value, m.unit),
            },
            { key: "by", header: c.columns.by, render: v => (v.auto ? r.by : (v.byName ?? "")) },
          ]}
          rows={m.values.map((v, i) => ({ ...v, i }))}
          rowKey={v => String(v.i)}
          empty={<Hint>{canEdit ? c.noHistory : c.noHistoryReader}</Hint>}
        />
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => onOpen("value")}>
            {c.addValue}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpen("edit")}>
            {c.edit}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpen("remove")}>
            {c.remove}
          </Button>
        </div>
      )}
    </SettingsBlock>
  );
};

/**
 * 12-29 (owner): the numbers a PRD may bet on, each with its history. The first one switches the
 * Hub to the shelf, and taking off the last switches it back, so both are said before they happen.
 */
export const MetricsSettings: React.FC = () => {
  const query = useGetHubMetricsQuery(undefined, hubWatch(false));
  const [open, setOpen] = useState<Open>(null);
  const metrics = query.data?.metrics ?? [];
  const canEdit = !!query.data?.canEdit;
  const goals = query.data?.goals ?? [];
  const close = () => setOpen(null);
  return (
    <SettingsPage testId="hub-settings-metrics">
      <SettingsHead title={c.title} intro={c.intro} />
      <HubQueryState query={query} loading={c.loading} failed={c.loadFailed}>
        {metrics.length ? (
          metrics.map(m => (
            <MetricBlock
              key={m.id}
              metric={m}
              canEdit={canEdit}
              onOpen={what => setOpen({ what, metric: m, last: metrics.length === 1 })}
            />
          ))
        ) : (
          <section
            data-testid="hub-metrics-empty"
            className="flex flex-col gap-2 border border-solid border-border-medium bg-white p-6"
          >
            <h3 className="m-0 text-lg font-semibold">{c.emptyTitle}</h3>
            <p className="m-0 max-w-[720px] text-base text-typography-900">{c.emptyWhat}</p>
            {!canEdit && <Hint>{c.emptyReader}</Hint>}
          </section>
        )}
        {canEdit ? (
          <div>
            <Button
              variant={metrics.length ? "secondary" : "primary"}
              onClick={() => setOpen({ what: "add" })}
            >
              {c.add}
            </Button>
          </div>
        ) : (
          metrics.length > 0 && <Hint>{c.readOnly}</Hint>
        )}
      </HubQueryState>
      {open?.what === "add" && <MetricDialog goals={goals} onClose={close} />}
      {open?.what === "edit" && <MetricDialog metric={open.metric} goals={goals} onClose={close} />}
      {open?.what === "value" && <ValueDialog metric={open.metric} onClose={close} />}
      {open?.what === "remove" && (
        <RemoveDialog metric={open.metric} last={open.last} onClose={close} />
      )}
    </SettingsPage>
  );
};
