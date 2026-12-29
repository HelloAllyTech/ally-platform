import React, { useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  DateField,
  Field,
  InlineMessage,
  Input,
  Textarea,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import type { HubGeneratedDraft } from "@api/productHubGenerator";
import {
  type HubCheckKind,
  type HubEffortSize,
  type HubOnePage,
  type HubPrdEdit,
  useEditHubPrdMutation,
} from "@api/productHubShelf";

import { checkLabel, editCopy as c, effortLabel } from "./copy";
import { PickOne } from "./PickOne";
import { today, withUnit } from "./prdWords";

/** ally-be cuts anything longer without a word, so the form stops at it. */
const TEXT_MAX = 400;
const SEES_MAX = 4;
const LINES_MAX = 20;
/** ally-be takes a date within the next year. */
const DAYS_AHEAD = 365;

const formOf = (draft: HubGeneratedDraft, page: HubOnePage) => ({
  title: draft.title,
  build: page.bet.build,
  who: page.bet.who,
  to: page.bet.to === null ? "" : String(page.bet.to),
  by: page.bet.by,
  because: page.bet.because,
  collect: page.bet.collect,
  objection: page.objection.text,
  answer: page.objection.answer,
  size: page.effort.size as string,
  sizeWhy: page.effort.why,
  sees: page.sees.join("\n"),
  parts: (draft.miniPrd?.userStories ?? []).join("\n"),
  notIncluded: (draft.miniPrd?.notIncluded ?? []).join("\n"),
  existing: (draft.miniPrd?.existing ?? []).join("\n"),
  kind: page.check.kind as string,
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
  const changed = (k: keyof Form) => now[k].trim() !== was[k].trim();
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
  draft: HubGeneratedDraft;
  page: HubOnePage;
  onClose: () => void;
}> = ({ draft, page, onClose }) => {
  const [was, setWas] = useState(() => formOf(draft, page));
  const [form, setForm] = useState(was);
  // Someone changed it meanwhile: their words come in, except where I have typed.
  const fresh = JSON.stringify(formOf(draft, page));
  const [seen, setSeen] = useState(fresh);
  if (fresh !== seen) {
    const next = JSON.parse(fresh) as Form;
    const keys = Object.keys(next) as (keyof Form)[];
    setSeen(fresh);
    setWas(next);
    setForm(f => Object.fromEntries(keys.map(k => [k, f[k] === was[k] ? next[k] : f[k]])) as Form);
  }
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useEditHubPrdMutation();
  const f = c.fields;
  const { metric } = page;
  const measured = page.bet.to !== null;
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
    if (!edit || !ready || saving.isLoading) return;
    setProblem(null);
    try {
      const { changed } = await save({ id: draft.id, edit }).unwrap();
      toast.success(changed.length ? c.saved : c.nothing);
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
        <Field label={f.title}>
          <Input value={form.title} maxLength={200} onChange={e => set("title")(e.target.value)} />
        </Field>
        {words("build", f.build)}
        {words("who", f.who)}
        {measured && (
          <Field
            label={f.to(metric.name)}
            hint={
              page.bet.from === null
                ? undefined
                : f.toHint(withUnit(page.bet.from, metric.unit), metric.direction)
            }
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
            max={today(new Date(Date.now() + DAYS_AHEAD * 86_400_000))}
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
          <Button type="submit" variant="primary" disabled={!ready} loading={saving.isLoading}>
            {saving.isLoading ? c.saving : c.save}
          </Button>
          <Button variant="secondary" disabled={saving.isLoading} onClick={onClose}>
            {c.cancel}
          </Button>
        </div>
      </div>
    </form>
  );
};
