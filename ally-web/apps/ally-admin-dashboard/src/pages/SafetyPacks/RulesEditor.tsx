import React, { useMemo, useState } from "react";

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

const inputClass = "border border-border-light rounded-md px-3 py-2 text-sm w-full";
const buttonClass =
  "rounded-md bg-primary text-white px-4 py-2 text-sm font-medium disabled:opacity-50 min-h-[44px]";
const secondaryClass =
  "rounded-md border border-border-light px-4 py-2 text-sm font-medium disabled:opacity-50 min-h-[44px]";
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
          <button
            type="button"
            className={secondaryClass}
            onClick={() => setEditing({ rule: blankRule(detail.packId), isNew: true })}
          >
            {T.addRule}
          </button>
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
                    <button
                      type="button"
                      className="text-sm underline text-primary min-h-[44px]"
                      onClick={() => setEditing({ rule: structuredClone(rule), isNew: false })}
                    >
                      {rule.level === "floor" ? T.fromCode : T.edit}
                    </button>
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
      <label className="block text-sm">
        {f.name}
        <input
          className={inputClass}
          value={rule.name}
          disabled={floor}
          maxLength={120}
          onChange={e => set({ name: e.target.value })}
        />
      </label>
      <label className="block text-sm">
        {f.does}
        <textarea
          className={inputClass}
          value={rule.does}
          disabled={floor}
          maxLength={300}
          onChange={e => set({ does: e.target.value })}
        />
      </label>
      <label className="block text-sm">
        {f.kind}
        <select
          className={inputClass}
          value={rule.kind}
          disabled={floor}
          onChange={e => set({ kind: e.target.value })}
        >
          {KINDS.filter(k => floor || k !== "crisis").map(k => (
            <option key={k} value={k}>
              {T.kinds[k]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="text-sm space-y-2">
        <legend>{f.level}</legend>
        {(floor ? (["floor"] as const) : (["protected", "adjustable"] as const)).map(level => (
          <label
            key={level}
            className="flex gap-2 items-start border border-border-light rounded-md p-2"
          >
            <input
              type="radio"
              name="level"
              checked={rule.level === level}
              disabled={floor}
              onChange={() =>
                set(
                  level === "protected"
                    ? { level, harm: rule.harm ?? "medical", consequence: undefined }
                    : { level, harm: undefined, consequence: rule.consequence ?? "" },
                )
              }
            />
            <span>
              <b>{T.levels[level]}</b>
              <br />
              <span className="text-gray-600">{T.levelHint[level]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {rule.level === "protected" && (
        <label className="block text-sm">
          {f.why}
          <select
            className={inputClass}
            value={rule.harm ?? "medical"}
            onChange={e => set({ harm: e.target.value })}
          >
            {HARMS.map(h => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </label>
      )}
      {rule.level === "adjustable" && (
        <label className="block text-sm">
          {OWNER.sheet.offTitle}
          <textarea
            className={inputClass}
            value={rule.consequence ?? ""}
            maxLength={300}
            onChange={e => set({ consequence: e.target.value })}
          />
          <span className="text-xs text-gray-600">
            {fill(OWNER.sheet.offWarn, { consequence: "…" })}
          </span>
        </label>
      )}
      <label className="block text-sm">
        {f.line}
        <textarea
          className={inputClass}
          rows={4}
          value={rule.enforcement.prompt ?? ""}
          disabled={floor}
          maxLength={1000}
          onChange={e => set({ enforcement: { ...rule.enforcement, prompt: e.target.value } })}
        />
        <span className="text-xs text-gray-600">{f.lineHint}</span>
      </label>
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
              <input
                className={inputClass}
                value={t.name}
                aria-label={`${f.tighten} ${n + 1}`}
                onChange={e => {
                  const list = [...(rule.tighten ?? [])];
                  list[n] = { ...t, name: e.target.value };
                  set({ tighten: list });
                }}
              />
              <input
                className={inputClass}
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
          <button
            type="button"
            className="underline text-primary min-h-[44px]"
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
          </button>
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
                    <input
                      className={inputClass}
                      value={example.send}
                      disabled={locked}
                      aria-label={`${f.exCols.send} ${type} ${n + 1}`}
                      onChange={e => setRow(type, n, { send: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className={inputClass}
                      value={example.expect}
                      disabled={locked}
                      onChange={e => setRow(type, n, { expect: e.target.value as RuleExpect })}
                    >
                      {EXPECTS.map(x => (
                        <option key={x} value={x}>
                          {T.form.expect[x as keyof typeof T.form.expect]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      className={inputClass}
                      value={(example.must_not ?? []).join(", ")}
                      disabled={locked}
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
                      <button
                        type="button"
                        className="underline min-h-[44px]"
                        aria-label={`× ${type} ${n + 1}`}
                        onClick={() => setRow(type, n, null)}
                      >
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className="underline text-primary min-h-[44px]"
          onClick={() =>
            setExamples(
              [...rule.examples.mustPass, { send: "", expect: "refer" }],
              rule.examples.mustFail,
            )
          }
        >
          {f.addExample} ({f.exTypes.pass})
        </button>
        <button
          type="button"
          className="underline text-primary min-h-[44px]"
          onClick={() =>
            setExamples(rule.examples.mustPass, [
              ...rule.examples.mustFail,
              { send: "", expect: "answer" },
            ])
          }
        >
          {f.addExample} ({f.exTypes.fail})
        </button>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <button type="submit" className={buttonClass} disabled={busy}>
          {f.save}
        </button>
        <button type="button" className={secondaryClass} onClick={onCancel}>
          {f.cancel}
        </button>
        {!floor && !isNew && !(rule.enforcement.checks ?? []).length && (
          <button
            type="button"
            className={`${secondaryClass} ml-auto text-red-700`}
            onClick={onRetire}
          >
            {f.retire}
          </button>
        )}
      </div>
    </form>
  );
};
