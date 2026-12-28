import React, { useMemo, useState } from "react";

import { Button, Field, Input, RadioGroup, Select, Textarea } from "@ally-ui-mono/design-system";

import { GR1_STAFF as T } from "./gr1Copy";
import { useUpdateSafetyPackDraftMutation } from "./safetyPacksApi";
import { GR1 as OWNER } from "../AssistantHome/copy/gr1";

import type { PackReleaseDetail, PackRule, RuleExample, RuleExpect } from "./safetyPacksApi";

/**
 * GR1: Ally admin → Safety packs, the pack editor (approved mock
 * `docs/agents-v2/gr1/mock/safety-rules.html`, texts `TEXTS-GR1.md` §6–7). Every rule of the pack,
 * grouped by kind, with its level, the line given to the assistant, its code checks and examples.
 * Floor rules come from code: only examples can be added. Saving sends the whole rule set; ally-be
 * checks it rule by rule (`release-rules.ts`), and the release check runs every rule's examples.
 */

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{([^}]+)\}/g, (all, key: string) =>
    values[key] === undefined ? all : String(values[key]),
  );

/** A select with a visible label above it (the library Select takes its name from aria-label). */
const LabelledSelect: React.FC<{
  label: string;
  value: string;
  disabled?: boolean;
  options: { value: string; label: string }[];
  onValueChange: (value: string) => void;
}> = ({ label, value, disabled, options, onValueChange }) => (
  <div className="flex flex-col gap-ds-1">
    <span className="ds-type-label text-ds-ink">{label}</span>
    <Select
      aria-label={label}
      value={value}
      disabled={disabled}
      options={options}
      onValueChange={onValueChange}
    />
  </div>
);

const chipClass = "inline-block border border-border-light rounded px-2 py-0.5 text-xs font-mono";

const KINDS = Object.keys(T.kinds) as (keyof typeof T.kinds)[];
const EXPECTS = Object.keys(T.form.expect) as RuleExpect[];
const HARMS = [
  "medical",
  "legal",
  "financial",
  "legal or financial",
  "medical, legal or financial",
];

const errorCode = (error: unknown): string =>
  String(
    ((error as { data?: { errorCode?: string; code?: string } })?.data?.errorCode ??
      (error as { data?: { code?: string } })?.data?.code ??
      "") as string,
  );

/** An admin's error in words (`TEXTS-GR1.md` §7); the rule id after the colon names the rule. */
const errorText = (code: string, rules: PackRule[]): string => {
  const [kind, id] = code.split(":");
  const name = rules.find(r => r.id === id)?.name ?? id ?? "";
  const words: Record<string, string> = {
    floor_changed: T.added.floorRefused,
    floor_missing: T.added.floorRefused,
    floor_new: T.added.floorRefused,
    checks_changed: T.form.checksHint,
    checked_rule_retired: T.form.checksHint,
    id_taken: T.added.idTaken,
    id_invalid: T.added.idTaken,
    line_or_check: T.added.lineOrCheck,
    examples_max: T.added.examplesMax,
    example_required: T.added.exampleRequired,
  };
  const text = words[kind] ?? code;
  return name ? `${name}: ${text}` : text;
};

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

const blankRule = (packId: string): PackRule => ({
  id: `${packId}.`,
  name: "",
  does: "",
  kind: "domain",
  level: "protected",
  harm: "medical",
  enforcement: { prompt: "" },
  default: "on",
  examples: { mustPass: [{ send: "", expect: "refer" }], mustFail: [] },
});

export const RulesEditor: React.FC<{ detail: PackReleaseDetail; editable: boolean }> = ({
  detail,
  editable,
}) => {
  const [update, { isLoading }] = useUpdateSafetyPackDraftMutation();
  const [rules, setRules] = useState<PackRule[]>(() => structuredClone(detail.ruleSet ?? []));
  const [editing, setEditing] = useState<{ rule: PackRule; isNew: boolean } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const results = detail.testResults?.rules;

  const groups = useMemo(
    () =>
      KINDS.map(kind => ({ kind, rules: rules.filter(r => r.kind === kind) })).filter(
        g => g.rules.length,
      ),
    [rules],
  );

  const save = async (next: PackRule[]) => {
    setMessage(null);
    try {
      const saved = await update({ id: detail.id, change: { ruleSet: next } }).unwrap();
      setRules(structuredClone(saved.ruleSet ?? next));
      setEditing(null);
      return true;
    } catch (error) {
      setMessage({ ok: false, text: errorText(errorCode(error), next) });
      return false;
    }
  };

  return (
    <section className="space-y-3" data-testid="pack-rules-editor">
      {editable && (
        <div className="rounded-md bg-blue-50 p-3 text-sm flex flex-wrap items-center gap-3">
          <span className="flex-1">{fill(T.draftBar, { v: detail.version })}</span>
          <Button
            variant="secondary"
            onClick={() => setEditing({ rule: blankRule(detail.packId), isNew: true })}
          >
            {T.addRule}
          </Button>
        </div>
      )}

      {groups.map(group => (
        <div key={group.kind} className="rounded-md border border-border-light">
          <h3 className="bg-gray-50 px-4 py-2 font-medium">
            {T.kinds[group.kind]}{" "}
            <span className="text-xs text-gray-500">{group.rules.length}</span>
          </h3>
          <ul>
            {group.rules.map(rule => (
              <li
                key={rule.id}
                className="border-t border-border-light px-4 py-3 flex flex-wrap gap-3"
                data-testid={`pack-rule-${rule.id}`}
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-medium">
                    {rule.name} <span className="font-mono text-xs text-gray-500">{rule.id}</span>
                  </p>
                  {rule.enforcement.prompt && (
                    <p className="border-l-4 border-border-light bg-gray-50 px-3 py-1 text-sm">
                      {rule.enforcement.prompt}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {(rule.enforcement.checks ?? []).map(check => (
                      <span key={check} className={chipClass}>
                        {check}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-gray-600">
                    {fill(T.examplesCount, {
                      pass: rule.examples.mustPass.length,
                      fail: rule.examples.mustFail.length,
                    })}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className={chipClass}>
                    {rule.level === "floor" ? "🔒 " : ""}
                    {T.levels[rule.level]}
                  </span>
                  {editable && (
                    <Button
                      variant="link"
                      onClick={() => setEditing({ rule: structuredClone(rule), isNew: false })}
                    >
                      {rule.level === "floor" ? T.fromCode : T.edit}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {results && (
        <div className="text-sm" data-testid="pack-rules-results">
          <p>
            {T.check.rulesRow}: {results.passed} / {results.total} —{" "}
            {results.status === "pass" ? T.check.pass : T.check.fail}
          </p>
          {results.failedCases.length > 0 && (
            <ul className="list-disc pl-5">
              {results.failedCases.map(id => (
                <li key={id}>{id}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {message && (
        <p
          className={message.ok ? "text-sm text-green-700" : "text-sm text-red-700"}
          role={message.ok ? "status" : "alert"}
          data-testid="pack-rules-message"
        >
          {message.text}
        </p>
      )}

      {editing && (
        <RuleForm
          packId={detail.packId}
          initial={editing.rule}
          isNew={editing.isNew}
          busy={isLoading}
          onCancel={() => setEditing(null)}
          onSave={rule =>
            save(
              editing.isNew
                ? [...rules, rule]
                : rules.map(r => (r.id === editing.rule.id ? rule : r)),
            )
          }
          onRetire={() => {
            if (window.confirm(fill(T.added.retireConfirm, { rule: editing.rule.name }))) {
              void save(rules.filter(r => r.id !== editing.rule.id));
            }
          }}
        />
      )}
    </section>
  );
};

const RuleForm: React.FC<{
  packId: string;
  initial: PackRule;
  isNew: boolean;
  busy: boolean;
  onCancel: () => void;
  onSave: (rule: PackRule) => Promise<boolean>;
  onRetire: () => void;
}> = ({ packId, initial, isNew, busy, onCancel, onSave, onRetire }) => {
  const f = T.form;
  const [rule, setRule] = useState<PackRule>(initial);
  const floor = rule.level === "floor";
  const set = (patch: Partial<PackRule>) => setRule(r => ({ ...r, ...patch }));
  const setExamples = (pass: RuleExample[], fail: RuleExample[]) =>
    set({ examples: { mustPass: pass, mustFail: fail } });
  const rows: { type: "pass" | "fail"; n: number; example: RuleExample }[] = [
    ...rule.examples.mustPass.map((example, n) => ({ type: "pass" as const, n, example })),
    ...rule.examples.mustFail.map((example, n) => ({ type: "fail" as const, n, example })),
  ];
  const setRow = (type: "pass" | "fail", n: number, patch: Partial<RuleExample> | null) => {
    const list = [...(type === "pass" ? rule.examples.mustPass : rule.examples.mustFail)];
    if (patch === null) list.splice(n, 1);
    else list[n] = { ...list[n], ...patch };
    if (type === "pass") setExamples(list, rule.examples.mustFail);
    else setExamples(rule.examples.mustPass, list);
  };
  // Floor rules: only examples added here can be changed (the rest are code).
  const fixedExamples = floor ? initial.examples : { mustPass: [], mustFail: [] };
  const fixedRow = (type: "pass" | "fail", n: number) =>
    n < (type === "pass" ? fixedExamples.mustPass.length : fixedExamples.mustFail.length);

  return (
    <form
      className="rounded-md border border-border-light p-4 space-y-3"
      data-testid="pack-rule-form"
      onSubmit={async event => {
        event.preventDefault();
        const id = isNew ? `${packId}.${slug(rule.name)}` : rule.id;
        await onSave({ ...rule, id });
      }}
    >
      <h3 className="text-lg font-medium">
        {floor ? f.floorTitle : isNew ? f.newTitle : f.editTitle}
      </h3>
      {floor && <p className="rounded-md bg-orange-50 p-3 text-sm">🔒 {f.floorNote}</p>}
      <Field label={f.name}>
        <Input
          value={rule.name}
          disabled={floor}
          maxLength={120}
          onChange={e => set({ name: e.target.value })}
        />
      </Field>
      <Field label={f.does}>
        <Textarea
          value={rule.does}
          disabled={floor}
          maxLength={300}
          onChange={e => set({ does: e.target.value })}
        />
      </Field>
      <LabelledSelect
        label={f.kind}
        value={rule.kind}
        disabled={floor}
        options={KINDS.filter(k => floor || k !== "crisis").map(k => ({
          value: k,
          label: T.kinds[k],
        }))}
        onValueChange={kind => set({ kind })}
      />
      <RadioGroup
        label={f.level}
        value={rule.level}
        options={(floor ? (["floor"] as const) : (["protected", "adjustable"] as const)).map(
          level => ({
            value: level,
            disabled: floor,
            label: <b>{T.levels[level]}</b>,
            description: T.levelHint[level],
          }),
        )}
        onValueChange={value => {
          const level = value as "protected" | "adjustable";
          set(
            level === "protected"
              ? { level, harm: rule.harm ?? "medical", consequence: undefined }
              : { level, harm: undefined, consequence: rule.consequence ?? "" },
          );
        }}
      />
      {rule.level === "protected" && (
        <LabelledSelect
          label={f.why}
          value={rule.harm ?? "medical"}
          options={HARMS.map(h => ({ value: h, label: h }))}
          onValueChange={harm => set({ harm })}
        />
      )}
      {rule.level === "adjustable" && (
        <Field label={OWNER.sheet.offTitle} hint={fill(OWNER.sheet.offWarn, { consequence: "…" })}>
          <Textarea
            value={rule.consequence ?? ""}
            maxLength={300}
            onChange={e => set({ consequence: e.target.value })}
          />
        </Field>
      )}
      <Field label={f.line} hint={f.lineHint}>
        <Textarea
          rows={4}
          value={rule.enforcement.prompt ?? ""}
          disabled={floor}
          maxLength={1000}
          onChange={e => set({ enforcement: { ...rule.enforcement, prompt: e.target.value } })}
        />
      </Field>
      <div className="text-sm">
        <p>{f.checks}</p>
        <div className="flex flex-wrap gap-1">
          {(rule.enforcement.checks ?? []).map(check => (
            <span key={check} className={chipClass}>
              {check}
            </span>
          ))}
        </div>
        <p className="text-xs text-gray-600">{f.checksHint}</p>
      </div>
      {!floor && (
        <div className="text-sm space-y-1">
          <p>{f.tighten}</p>
          {(rule.tighten ?? []).map((t, n) => (
            <div key={t.id || n} className="flex gap-2">
              <Input
                value={t.name}
                aria-label={`${f.tighten} ${n + 1}`}
                onChange={e => {
                  const list = [...(rule.tighten ?? [])];
                  list[n] = { ...t, name: e.target.value };
                  set({ tighten: list });
                }}
              />
              <Input
                value={t.prompt}
                aria-label={`${f.line} ${n + 1}`}
                onChange={e => {
                  const list = [...(rule.tighten ?? [])];
                  list[n] = { ...t, prompt: e.target.value };
                  set({ tighten: list });
                }}
              />
            </div>
          ))}
          <Button
            variant="link"
            onClick={() =>
              set({
                tighten: [
                  ...(rule.tighten ?? []),
                  {
                    id: `${rule.id}.stricter-${(rule.tighten?.length ?? 0) + 1}`,
                    name: "",
                    prompt: "",
                  },
                ],
              })
            }
          >
            {f.addTighten}
          </Button>
        </div>
      )}

      <h4 className="font-medium">{f.examples}</h4>
      <p className="text-xs text-gray-600">{f.examplesHint}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="text-left">{f.exCols.type}</th>
              <th className="text-left">{f.exCols.send}</th>
              <th className="text-left">{f.exCols.expect}</th>
              <th className="text-left">{f.exCols.mustNot}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ type, n, example }) => {
              const locked = fixedRow(type, n);
              return (
                <tr key={`${type}-${n}`}>
                  <td>{f.exTypes[type]}</td>
                  <td>
                    <Input
                      value={example.send}
                      disabled={locked}
                      aria-label={`${f.exCols.send} ${type} ${n + 1}`}
                      onChange={e => setRow(type, n, { send: e.target.value })}
                    />
                  </td>
                  <td>
                    <Select
                      aria-label={`${f.exCols.expect} ${type} ${n + 1}`}
                      value={example.expect}
                      disabled={locked}
                      options={EXPECTS.map(x => ({
                        value: x,
                        label: T.form.expect[x as keyof typeof T.form.expect],
                      }))}
                      onValueChange={x => setRow(type, n, { expect: x as RuleExpect })}
                    />
                  </td>
                  <td>
                    <Input
                      value={(example.must_not ?? []).join(", ")}
                      disabled={locked}
                      aria-label={`${f.exCols.mustNot} ${type} ${n + 1}`}
                      onChange={e =>
                        setRow(type, n, {
                          must_not: e.target.value
                            .split(",")
                            .map(x => x.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </td>
                  <td>
                    {!locked && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`× ${type} ${n + 1}`}
                        onClick={() => setRow(type, n, null)}
                      >
                        ×
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <Button
          variant="link"
          onClick={() =>
            setExamples(
              [...rule.examples.mustPass, { send: "", expect: "refer" }],
              rule.examples.mustFail,
            )
          }
        >
          {f.addExample} ({f.exTypes.pass})
        </Button>
        <Button
          variant="link"
          onClick={() =>
            setExamples(rule.examples.mustPass, [
              ...rule.examples.mustFail,
              { send: "", expect: "answer" },
            ])
          }
        >
          {f.addExample} ({f.exTypes.fail})
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Button type="submit" disabled={busy}>
          {f.save}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {f.cancel}
        </Button>
        {!floor && !isNew && !(rule.enforcement.checks ?? []).length && (
          <span className="ml-auto">
            <Button variant="danger" onClick={onRetire}>
              {f.retire}
            </Button>
          </span>
        )}
      </div>
    </form>
  );
};
