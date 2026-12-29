import React, { useState } from "react";

import { toast } from "sonner";

import {
  Button,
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

/** Add a metric (its first value with it), or change what one says. */
const MetricDialog: React.FC<{ metric?: HubMetric; onClose: () => void }> = ({
  metric,
  onClose,
}) => {
  const [name, setName] = useState(metric?.name ?? "");
  const [unit, setUnit] = useState(metric?.unit ?? "");
  const [direction, setDirection] = useState<string>(metric?.direction ?? "up");
  const [how, setHow] = useState(metric?.how ?? "");
  const [value, setValue] = useState("");
  const [day, setDay] = useState(today());
  const [add] = useAddHubMetricMutation();
  const [change] = useChangeHubMetricMutation();
  const body = {
    name: name.trim(),
    unit: unit.trim(),
    direction: direction === "down" ? ("down" as const) : ("up" as const),
    how: how.trim(),
  };
  const first = numberOf(value);
  return (
    <SaveDialog
      title={metric ? f.editTitle : f.addTitle}
      ready={!!body.name && !!day}
      done={metric ? c.saved : c.added}
      save={() =>
        metric
          ? change({ id: metric.id, ...body }).unwrap()
          : add({
              ...body,
              ...(first === undefined ? {} : { value: first, measuredOn: day }),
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
      <Field label={f.how} hint={f.howHint}>
        <Textarea rows={3} value={how} maxLength={600} onChange={e => setHow(e.target.value)} />
      </Field>
      {!metric && (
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
      summary={`${now} · ${m.direction === "up" ? c.up : c.down}`}
    >
      <div className="flex flex-col gap-1">
        <SubHead>{c.how}</SubHead>
        <Hint>{m.how || c.noHow}</Hint>
      </div>
      <div className="flex flex-col gap-2">
        <SubHead>{c.history}</SubHead>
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
            { key: "by", header: c.columns.by, render: v => v.byName ?? "" },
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
      {open?.what === "add" && <MetricDialog onClose={close} />}
      {open?.what === "edit" && <MetricDialog metric={open.metric} onClose={close} />}
      {open?.what === "value" && <ValueDialog metric={open.metric} onClose={close} />}
      {open?.what === "remove" && (
        <RemoveDialog metric={open.metric} last={open.last} onClose={close} />
      )}
    </SettingsPage>
  );
};
