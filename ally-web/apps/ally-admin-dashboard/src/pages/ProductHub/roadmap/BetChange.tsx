import React, { useState } from "react";

import { toast } from "sonner";

import {
  Button,
  DateField,
  Dialog,
  Field,
  InlineMessage,
  Input,
  Select,
  Textarea,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubBetChangeInput,
  type HubBetView,
  useChangeHubBetMutation,
  useTakeBackHubBetChangeMutation,
} from "@api/productHubRoadmap";
import { type HubEffortSize, useGetHubMetricsQuery } from "@api/productHubShelf";

import { shortDate } from "../copy";
import { ChangedParts } from "../shelf/ChangedParts";
import { changeCopy as c, editCopy, effortLabel } from "../shelf/copy";
import { PickOne } from "../shelf/PickOne";
import { goalOf, today, withUnit } from "../shelf/prdWords";

/** ally-be cuts anything longer, so the form stops at it. */
const TEXT_MAX = 400;
/** ally-be takes a date within the next year. */
const DAYS_AHEAD = 365;

/** The form is longer than its window: a refusal at its end must be seen. */
const showProblem = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: "nearest" });

type Changeable = HubBetView & { effort: NonNullable<HubBetView["effort"]> };

const formOf = (v: Changeable) => ({
  metricId: v.bet.metricId,
  to: String(goalOf(v.bet, v.metric).to ?? ""),
  by: v.bet.by,
  because: v.bet.because,
  collect: goalOf(v.bet, v.metric).collect,
  who: v.bet.who,
  size: v.effort.size as string,
  sizeWhy: v.effort.why,
  why: "",
});
type Form = ReturnType<typeof formOf>;

const BetChangeDialog: React.FC<{
  code: string;
  view: Changeable;
  /** A product owner's change needs nobody's yes. */
  owner: boolean;
  onClose: () => void;
}> = ({ code, view, owner, onClose }) => {
  const [was] = useState(() => formOf(view));
  const [form, setForm] = useState(was);
  const [lastDay] = useState(() => today(new Date(Date.now() + DAYS_AHEAD * 86_400_000)));
  const [problem, setProblem] = useState<string | null>(null);
  const [change, changing] = useChangeHubBetMutation();
  const metrics = useGetHubMetricsQuery().data?.metrics ?? [];
  const f = editCopy.fields;
  const moved = form.metricId !== was.metricId;
  const metric = (moved && metrics.find(m => m.id === form.metricId)) || view.metric;
  const g = goalOf(view.bet, metric);
  // The work's own number stays when it is to help another metric.
  const from = moved && !g.own ? metric.value : g.from;
  const set = (k: keyof Form) => (v: string) => setForm(x => ({ ...x, [k]: v }));
  const changed = (k: keyof Form) => form[k].trim() !== was[k].trim();
  const parts = moved || changed("who") || changed("by") || changed("size") || changed("to");
  const badNumber = from !== null && (!form.to.trim() || !Number.isFinite(Number(form.to)));
  const passed = form.by < today();
  const ready = parts && !badNumber && !passed && form.why.trim().length > 2;
  const go = async () => {
    if (!ready || changing.isLoading) return;
    setProblem(null);
    const text = (k: "who" | "by" | "because" | "collect" | "sizeWhy") =>
      changed(k) ? form[k].trim() : undefined;
    const body: HubBetChangeInput = {
      metricId: moved ? form.metricId : undefined,
      to: from !== null && ((moved && !g.own) || changed("to")) ? Number(form.to) : undefined,
      who: text("who"),
      by: text("by"),
      because: text("because"),
      collect: text("collect"),
      size: changed("size") ? (form.size as HubEffortSize) : undefined,
      sizeWhy: text("sizeWhy"),
      why: form.why.trim(),
    };
    try {
      await change({ code, change: body }).unwrap();
      toast.success(owner ? c.saved : c.sent);
      onClose();
    } catch (e) {
      setProblem(hubErrorMessage(e, c.failed));
    }
  };
  const words = (k: keyof Form, label: string) => (
    <Field label={label}>
      <Textarea
        autoGrow
        rows={2}
        value={form[k]}
        maxLength={TEXT_MAX}
        onChange={e => set(k)(e.target.value)}
      />
    </Field>
  );
  const choices = metrics.some(m => m.id === was.metricId) ? metrics : [view.metric, ...metrics];
  return (
    <Dialog
      open
      title={c.change}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            loading={changing.isLoading}
            onClick={() => void go()}
          >
            {changing.isLoading ? c.sending : owner ? c.save : c.send}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="bet-change-form">
        <p className="m-0 text-sm text-typography-700">{owner ? c.formAboutOwner : c.formAbout}</p>
        <Field label={g.own ? f.helps : f.metric} hint={metric.how || undefined}>
          <Select
            aria-label={g.own ? f.helps : f.metric}
            value={form.metricId}
            // A target belongs to its metric: another one starts without a number.
            onValueChange={id =>
              setForm(x => ({
                ...x,
                metricId: id,
                to: g.own ? x.to : id === was.metricId ? was.to : "",
              }))
            }
            options={choices.map(m => ({ value: m.id, label: m.name }))}
          />
        </Field>
        {from === null ? (
          words("collect", f.collect)
        ) : (
          <Field
            label={f.to(g.name)}
            hint={f.toHint(withUnit(from, g.unit), g.direction)}
            error={badNumber && (!moved || g.own || !!form.to) ? editCopy.number : undefined}
          >
            <Input
              type="number"
              step="any"
              value={form.to}
              onChange={e => set("to")(e.target.value)}
            />
          </Field>
        )}
        <Field label={f.by} error={passed ? c.datePassed : undefined}>
          <DateField
            value={form.by}
            min={today()}
            max={lastDay}
            locale="en-GB"
            onValueChange={set("by")}
          />
        </Field>
        {moved && words("because", f.because)}
        {words("who", f.who)}
        <PickOne
          label={f.size}
          value={form.size}
          onValueChange={set("size")}
          options={(Object.keys(effortLabel) as HubEffortSize[]).map(value => ({
            value,
            label: effortLabel[value],
          }))}
        />
        {changed("size") && words("sizeWhy", f.sizeWhy)}
        {words("why", c.whyChange)}
        {!parts && <p className="m-0 text-sm text-typography-700">{c.nothing}</p>}
        {problem && (
          <div ref={showProblem}>
            <InlineMessage tone="danger">{problem}</InlineMessage>
          </div>
        )}
      </div>
    </Dialog>
  );
};

/** On the bet's own card: change it, and see a change that waits or how the last one went. */
export const BetChange: React.FC<{ code: string; view: HubBetView; owner: boolean }> = ({
  code,
  view,
  owner,
}) => {
  const [open, setOpen] = useState(false);
  const { change, effort } = view;
  const waiting = change?.status === "waiting";
  const decided = change && !waiting ? change : null;
  return (
    <>
      {waiting && effort && (
        <div
          data-testid="bet-change-waiting"
          className="flex flex-col gap-3 border-0 border-t border-solid border-border-light pt-3"
        >
          <div className="flex flex-col gap-0.5">
            <h3 className="m-0 text-sm font-semibold text-typography-900">{c.waiting}</h3>
            <p className="m-0 text-sm text-typography-700">{c.waitingAbout}</p>
          </div>
          <ChangedParts
            changed={change.changed}
            before={{ bet: view.bet, metric: view.metric, effort: effort.size }}
            after={change}
          />
          <p className="m-0 break-words text-sm text-typography-900">{change.why}</p>
          <span className="text-xs text-typography-700">
            {c.asked(change.askedByName, shortDate(change.askedAt) ?? "")}
          </span>
        </div>
      )}
      {decided && (
        <p className="m-0 break-words text-sm text-typography-700">
          {(decided.status === "accepted" ? c.accepted : c.rejected)(
            decided.decidedByName,
            shortDate(decided.decidedAt) ?? "",
          )}
          {decided.comment && ` ${decided.comment}`}
        </p>
      )}
      {view.mayChange && effort && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {waiting ? c.changeAgain : c.change}
          </Button>
          {waiting && <TakeBack code={code} />}
        </div>
      )}
      {open && effort && (
        <BetChangeDialog
          code={code}
          view={{ ...view, effort }}
          owner={owner}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

const TakeBack: React.FC<{ code: string }> = ({ code }) => {
  const [takeBack, taking] = useTakeBackHubBetChangeMutation();
  return (
    <Button
      variant="ghost"
      loading={taking.isLoading}
      onClick={() =>
        void takeBack(code)
          .unwrap()
          .then(() => toast.success(c.takenBack))
          .catch(e => toast.error(hubErrorMessage(e, c.failed)))
      }
    >
      {c.takeBack}
    </Button>
  );
};
