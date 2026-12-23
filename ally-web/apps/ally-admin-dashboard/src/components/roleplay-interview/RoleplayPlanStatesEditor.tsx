import React, { useMemo, useState } from "react";

import { TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { RoleplayInterviewPlanState, RoleplayInterviewPlanStateEdit } from "@types";

import { Button } from "../button";
import { ButtonVariant } from "../types";

/** The platform's floor for a state's width (ally-be MIN_STATE_WIDTH). */
export const MIN_STATE_WIDTH = 50;

interface Row {
  key: string;
  name: string;
  guidelines: string;
  /** Where the state ends; the next one starts here. */
  upper: number;
  /** Its name in the plan, so moments follow a rename. Empty for a new state. */
  from: string;
}

interface RoleplayPlanStatesEditorProps {
  states: RoleplayInterviewPlanState[];
  /** Resolves with the server's problems when it refuses the edit, or null once saved. */
  onSave: (states: RoleplayInterviewPlanStateEdit[]) => Promise<string[] | null>;
  onCancel: () => void;
}

let nextKey = 0;
const key = () => `state-${(nextKey += 1)}`;

/**
 * The plan's states, editable on the plan card: names, guidelines and where each one ends. The
 * ranges always meet (a state starts where the one before ends), Rupture runs below 0 up to 0 and
 * the state after it is where sessions start, so only the fixed rules' widths can go wrong — and
 * those are shown as the trainer types. The server checks again on save.
 */
export const RoleplayPlanStatesEditor: React.FC<RoleplayPlanStatesEditorProps> = ({
  states,
  onSave,
  onCancel,
}) => {
  const s = en.roleplayInterview.plan.editStates;
  const [ruptureLower, setRuptureLower] = useState<number>(
    states[0]?.scoreLower ?? -MIN_STATE_WIDTH,
  );
  const [rows, setRows] = useState<Row[]>(() =>
    states.map((state, index) => ({
      key: key(),
      name: state.name,
      guidelines: state.guidelines,
      upper: index === 0 ? 0 : (state.scoreUpper ?? index * MIN_STATE_WIDTH),
      from: state.name,
    })),
  );
  const [saving, setSaving] = useState(false);
  const [serverProblems, setServerProblems] = useState<string[]>([]);

  const lowerOf = (index: number) => (index === 0 ? ruptureLower : rows[index - 1].upper);
  const isFixed = (index: number) => index === 0 || index === rows.length - 1;

  const problems = useMemo(() => {
    const found: string[] = [];
    const names = new Set<string>();
    rows.forEach((row, index) => {
      const label = row.name.trim() || s.untitled(index + 1);
      const lower = index === 0 ? ruptureLower : rows[index - 1].upper;
      if (!row.name.trim()) found.push(s.needsName(index + 1));
      if (!row.guidelines.trim()) found.push(s.needsGuidelines(label));
      if (row.upper - lower < MIN_STATE_WIDTH) {
        found.push(s.tooNarrow(label, row.upper - lower, MIN_STATE_WIDTH));
      }
      const lowered = row.name.trim().toLowerCase();
      if (lowered && names.has(lowered)) found.push(s.duplicate(row.name.trim()));
      names.add(lowered);
    });
    return found;
  }, [rows, ruptureLower, s]);

  const update = (index: number, patch: Partial<Row>) =>
    setRows(previous => previous.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  // A new state goes before Ready to end, 50 wide; Ready to end keeps its own width.
  const addState = () =>
    setRows(previous => {
      const last = previous[previous.length - 1];
      const before = previous[previous.length - 2];
      const lastWidth = last.upper - before.upper;
      const added: Row = {
        key: key(),
        name: "",
        guidelines: "",
        upper: before.upper + MIN_STATE_WIDTH,
        from: "",
      };
      return [
        ...previous.slice(0, -1),
        added,
        { ...last, upper: added.upper + Math.max(lastWidth, MIN_STATE_WIDTH) },
      ];
    });

  const removeState = (index: number) =>
    setRows(previous => previous.filter((_, i) => i !== index));

  const save = async () => {
    setSaving(true);
    setServerProblems([]);
    try {
      const refused = await onSave(
        rows.map((row, index) => ({
          name: row.name.trim(),
          guidelines: row.guidelines.trim(),
          scoreLower: lowerOf(index),
          scoreUpper: row.upper,
          ...(row.from ? { from: row.from } : {}),
        })),
      );
      if (refused) setServerProblems(refused);
    } finally {
      setSaving(false);
    }
  };

  const maxStates = 8;
  return (
    <div className="flex flex-col gap-3" data-testid="plan-states-editor">
      <p className="flex items-center gap-1 text-xs text-typography-600">
        {s.help}
        <Tooltip label={s.rules(MIN_STATE_WIDTH)} align="top">
          <button
            type="button"
            className="inline-flex cursor-pointer items-center"
            aria-label={s.rulesLabel}
          >
            <TooltipIcon />
          </button>
        </Tooltip>
      </p>
      <ol className="flex flex-col gap-3">
        {rows.map((row, index) => {
          const lower = lowerOf(index);
          const width = row.upper - lower;
          return (
            <li
              key={row.key}
              className="flex flex-col gap-2 rounded border border-border-light p-3"
              data-testid={`plan-state-row-${index}`}
            >
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-xs text-typography-600">
                  {s.name}
                  <input
                    value={row.name}
                    onChange={event => update(index, { name: event.target.value })}
                    readOnly={isFixed(index)}
                    title={isFixed(index) ? s.fixedName : undefined}
                    maxLength={80}
                    className="rounded border border-border-light px-2 py-1.5 text-sm text-typography-900 read-only:bg-neutral-50"
                  />
                </label>
                <label className="flex w-24 flex-col gap-1 text-xs text-typography-600">
                  {s.from}
                  <input
                    type="number"
                    value={lower}
                    onChange={event =>
                      index === 0 &&
                      setRuptureLower(Math.min(-1, Math.round(Number(event.target.value))))
                    }
                    readOnly={index !== 0}
                    title={index === 0 ? undefined : s.fromLinked}
                    className="rounded border border-border-light px-2 py-1.5 text-sm text-typography-900 read-only:bg-neutral-50"
                  />
                </label>
                <label className="flex w-24 flex-col gap-1 text-xs text-typography-600">
                  {s.to}
                  <input
                    type="number"
                    value={row.upper}
                    onChange={event =>
                      update(index, { upper: Math.round(Number(event.target.value)) })
                    }
                    readOnly={index === 0}
                    title={index === 0 ? s.ruptureEnds : undefined}
                    className="rounded border border-border-light px-2 py-1.5 text-sm text-typography-900 read-only:bg-neutral-50"
                  />
                </label>
                <span
                  className={`pb-2 text-xs ${width < MIN_STATE_WIDTH ? "text-support-error" : "text-typography-500"}`}
                >
                  {s.width(width)}
                </span>
                {index === 1 && (
                  <span className="mb-1.5 rounded bg-primary-50 px-1.5 py-0.5 text-xs text-primary-700">
                    {en.roleplayInterview.plan.starting}
                  </span>
                )}
                {!isFixed(index) && rows.length > 3 && (
                  <button
                    type="button"
                    onClick={() => removeState(index)}
                    className="pb-2 text-xs text-support-error hover:underline"
                    aria-label={s.removeLabel(row.name || s.untitled(index + 1))}
                  >
                    {s.remove}
                  </button>
                )}
              </div>
              <label className="flex flex-col gap-1 text-xs text-typography-600">
                {s.guidelines}
                <textarea
                  value={row.guidelines}
                  onChange={event => update(index, { guidelines: event.target.value })}
                  rows={2}
                  maxLength={2000}
                  className="rounded border border-border-light px-2 py-1.5 text-sm text-typography-900"
                />
              </label>
            </li>
          );
        })}
      </ol>
      {rows.length < maxStates && (
        <button
          type="button"
          onClick={addState}
          className="self-start text-sm text-primary-700 hover:underline"
        >
          {s.add}
        </button>
      )}
      {(problems.length > 0 || serverProblems.length > 0) && (
        <ul
          className="list-disc pl-5 text-xs text-support-error"
          role="alert"
          data-testid="plan-states-problems"
        >
          {[...problems, ...serverProblems.filter(p => !problems.includes(p))].map(problem => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant={ButtonVariant.SECONDARY}
          onClick={onCancel}
          disabled={saving}
          className="h-[36px] px-4"
        >
          {s.cancel}
        </Button>
        <Button
          variant={ButtonVariant.PRIMARY}
          onClick={() => void save()}
          disabled={saving || problems.length > 0}
          className="h-[36px] px-4"
        >
          {saving ? s.saving : s.save}
        </Button>
      </div>
    </div>
  );
};
