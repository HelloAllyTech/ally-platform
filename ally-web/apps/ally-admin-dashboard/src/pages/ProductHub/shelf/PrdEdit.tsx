import React, { useEffect, useRef, useState } from "react";

import {
  Button,
  DateField,
  Field,
  InlineMessage,
  Input,
  Select,
  Textarea,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import type {
  HubCheckKind,
  HubEffortSize,
  HubMiniPrd,
  HubOnePage,
  HubPrdEdit,
  HubShelfMetric,
} from "@api/productHubShelf";

import { checkLabel, editCopy as c, effortLabel } from "./copy";
import { PickOne } from "./PickOne";
import { goalOf, today, withUnit } from "./prdWords";

/** ally-be cuts anything longer without a word, so the form stops at it. */
const TEXT_MAX = 400;
const SEES_MAX = 4;
const LINES_MAX = 20;
/** ally-be takes a date within the next year. */
const DAYS_AHEAD = 365;

type Mini = HubMiniPrd | null | undefined;

const numberOf = (n: number | null) => (n === null ? "" : String(n));

const formOf = (title: string, page: HubOnePage, mini: Mini) => ({
  title,
  metricId: page.bet.metricId,
  build: page.bet.build,
  who: page.bet.who,
  to: numberOf(goalOf(page.bet, page.metric).to),
  by: page.bet.by,
  because: page.bet.because,
  collect: goalOf(page.bet, page.metric).collect,
  objection: page.objection.text,
  answer: page.objection.answer,
  size: (page.effort.size ?? "") as string,
  sizeWhy: page.effort.why,
  sees: page.sees.join("\n"),
  parts: (mini?.userStories ?? []).join("\n"),
  notIncluded: (mini?.notIncluded ?? []).join("\n"),
  existing: (mini?.existing ?? []).join("\n"),
  kind: (page.check.kind ?? "") as string,
  kindWhy: page.check.why,
  how: page.check.how,
});
type Form = ReturnType<typeof formOf>;

const linesOf = (v: string) =>
  v
    .split("\n")
    .map(x => x.trim())
    .filter(Boolean);

/** Only what changed, as ally-be takes it. Null when nothing did. */
const editOf = (was: Form, now: Form): HubPrdEdit | null => {
  const moved = now.metricId !== was.metricId;
  // Another metric needs its own target, even when the number typed is the same.
  const changed = (k: keyof Form) =>
    now[k].trim() !== was[k].trim() || (k === "to" && moved && !!now.to.trim());
  const pick = <T,>(keys: [keyof Form, string][]): T | undefined => {
    const out = keys
      .filter(([k]) => changed(k))
      .map(([k, name]) => [name, k === "to" ? Number(now[k]) : now[k].trim()]);
    return out.length ? (Object.fromEntries(out) as T) : undefined;
  };
  const list = (k: keyof Form) => (changed(k) ? linesOf(now[k]) : undefined);
  const edit: HubPrdEdit = {
    title: changed("title") ? now.title.trim() : undefined,
    bet: pick([
      ["metricId", "metricId"],
      ["build", "build"],
      ["who", "who"],
      ["to", "to"],
      ["by", "by"],
      ["because", "because"],
      ["collect", "collect"],
    ]),
    objection: pick([
      ["objection", "text"],
      ["answer", "answer"],
    ]),
    effort: pick([
      ["size", "size"],
      ["sizeWhy", "why"],
    ]),
    sees: list("sees"),
    check: pick([
      ["kind", "kind"],
      ["kindWhy", "why"],
      ["how", "how"],
    ]),
    userStories: list("parts"),
    notIncluded: list("notIncluded"),
    existing: list("existing"),
  };
  const sent = Object.entries(edit).filter(([, v]) => v !== undefined);
  return sent.length ? Object.fromEntries(sent) : null;
};

const listProblem = (value: string, max: number) => {
  const lines = linesOf(value);
  if (lines.length > max) return c.tooMany(max);
  return lines.some(x => x.length > TEXT_MAX) ? c.tooLong(TEXT_MAX) : undefined;
};

const group = "flex flex-col gap-4 border-0 border-t border-solid border-border-light py-5";

/** The page as a form, in the page's own order. What ally-be refuses is said here, edits kept. */
export const PrdEdit: React.FC<{
  title: string;
  page: HubOnePage;
  mini: Mini;
  /** A person's own page: the bet may move to another of these, and its title is the interview's. */
  metrics?: HubShelfMetric[];
  saving: boolean;
  saveLabel?: string;
  onSave: (edit: HubPrdEdit) => Promise<void>;
  onClose: () => void;
}> = ({ title, page, mini, metrics, saving, saveLabel = c.save, onSave, onClose }) => {
  const [was, setWas] = useState(() => formOf(title, page, mini));
  const [form, setForm] = useState(was);
  // Someone changed it meanwhile: their words come in, except where I have typed.
  const fresh = JSON.stringify(formOf(title, page, mini));
  const [seen, setSeen] = useState(fresh);
  if (fresh !== seen) {
    const next = JSON.parse(fresh) as Form;
    const keys = Object.keys(next) as (keyof Form)[];
    setSeen(fresh);
    setWas(next);
    setForm(f => Object.fromEntries(keys.map(k => [k, f[k] === was[k] ? next[k] : f[k]])) as Form);
  }
  const [lastDay] = useState(() => today(new Date(Date.now() + DAYS_AHEAD * 86_400_000)));
  const [problem, setProblem] = useState<string | null>(null);
  const f = c.fields;
  const metric = metrics?.find(m => m.id === form.metricId) ?? page.metric;
  const g = goalOf(page.bet, metric);
  const current = metrics && !g.own ? metric.value : g.from;
  const measured = metrics && !g.own ? metric.value !== null : g.to !== null;
  const set = (k: keyof Form) => (v: string) => setForm(x => ({ ...x, [k]: v }));
  const edit = editOf(was, form);
  const dirty = !!edit;
  const errors = {
    to: measured && (!form.to.trim() || !Number.isFinite(Number(form.to))) ? c.number : undefined,
    sees: listProblem(form.sees, SEES_MAX),
    parts: listProblem(form.parts, LINES_MAX),
    notIncluded: listProblem(form.notIncluded, LINES_MAX),
    existing: listProblem(form.existing, LINES_MAX),
  };
  const ready = dirty && !Object.values(errors).some(Boolean);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Edit went with the button that opened it: go on from the top of the form.
  const top = useRef<HTMLFormElement>(null);
  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView?.({ block: "start" });
  }, []);
  const go = async () => {
    if (!edit || !ready || saving) return;
    setProblem(null);
    try {
      await onSave(edit);
      onClose();
    } catch (e) {
      setProblem(hubErrorMessage(e, c.failed));
    }
  };
  const words = (k: keyof Form, label: string, max = TEXT_MAX) => (
    <Field label={label}>
      <Textarea
        autoGrow
        rows={2}
        value={form[k]}
        maxLength={max}
        onChange={e => set(k)(e.target.value)}
      />
    </Field>
  );
  const list = (k: "sees" | "parts" | "notIncluded" | "existing", label: string, hint: string) => (
    <Field label={label} hint={hint} error={errors[k]}>
      <Textarea autoGrow rows={3} value={form[k]} onChange={e => set(k)(e.target.value)} />
    </Field>
  );
  return (
    <form
      ref={top}
      tabIndex={-1}
      aria-label={c.title}
      data-testid="hub-prd-edit"
      className="flex scroll-mt-4 flex-col outline-none"
      onSubmit={e => {
        e.preventDefault();
        void go();
      }}
    >
      <div className={group}>
        {metrics ? (
          <Field label={f.metric} hint={metric.how || undefined}>
            <Select
              aria-label={f.metric}
              value={form.metricId}
              onValueChange={set("metricId")}
              options={metrics.map(m => ({ value: m.id, label: m.name }))}
            />
          </Field>
        ) : (
          <Field label={f.title}>
            <Input
              value={form.title}
              maxLength={200}
              onChange={e => set("title")(e.target.value)}
            />
          </Field>
        )}
        {words("build", f.build)}
        {words("who", f.who)}
        {measured && (
          <Field
            label={f.to(g.name)}
            hint={current === null ? undefined : f.toHint(withUnit(current, g.unit), g.direction)}
            error={errors.to}
          >
            <Input
              type="number"
              step="any"
              value={form.to}
              onChange={e => set("to")(e.target.value)}
            />
          </Field>
        )}
        <Field label={f.by}>
          <DateField
            value={form.by}
            min={today()}
            max={lastDay}
            locale="en-GB"
            onValueChange={set("by")}
          />
        </Field>
        {words("because", f.because)}
        {!measured && words("collect", f.collect)}
      </div>
      <div className={group}>
        {words("objection", f.objection)}
        {words("answer", f.answer)}
      </div>
      <div className={group}>
        <PickOne
          label={f.size}
          value={form.size}
          onValueChange={set("size")}
          options={(Object.keys(effortLabel) as HubEffortSize[]).map(value => ({
            value,
            label: effortLabel[value],
          }))}
        />
        {words("sizeWhy", f.sizeWhy)}
        {list("sees", f.sees, c.onePerLineMax(SEES_MAX))}
      </div>
      <div className={group}>
        {list("parts", f.parts, c.onePerLine)}
        {list("notIncluded", f.notIncluded, c.onePerLine)}
        {list("existing", f.existing, c.onePerLine)}
      </div>
      <div className={group}>
        <PickOne
          label={f.kind}
          value={form.kind}
          onValueChange={set("kind")}
          options={(Object.keys(checkLabel) as HubCheckKind[]).map(value => ({
            value,
            label: checkLabel[value],
          }))}
        />
        {words("kindWhy", f.kindWhy)}
        {words("how", f.how)}
      </div>
      <div className="sticky -bottom-3 z-10 md:-bottom-4 flex flex-col gap-3 border-0 border-t border-solid border-border-medium bg-white py-4">
        {problem && <InlineMessage tone="danger">{problem}</InlineMessage>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={!ready} loading={saving}>
            {saving ? c.saving : saveLabel}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {c.cancel}
          </Button>
        </div>
      </div>
    </form>
  );
};
