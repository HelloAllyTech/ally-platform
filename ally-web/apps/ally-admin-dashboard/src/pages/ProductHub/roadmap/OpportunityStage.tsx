import React from "react";

import { Select } from "@ally-ui-mono/design-system";
import type { HubStage } from "@api/productHubRoadmap";

import { parityCopy as p, stageLabel } from "../copy";
import { SaveState, useHeldValue } from "../hubLive";

/** Radix Select cannot hold an empty value: an option whose value is "" uses this stand-in. */
const NONE = "__none";

export const card = "border border-solid border-border-light bg-white";
export const cardHead = "m-0 text-base font-semibold uppercase text-typography-700";

/** The old Roadmap's stage, as the Hub shows it: Rough idea to Planned are all still Opportunity. */
export const hubStageOfIdea = (stage: string | undefined | null): HubStage => {
  if (stage === "building" || stage === "released") return stage;
  if (stage === "not_pursuing" || stage === "archived") return stage;
  return "to_build";
};

const tagTone: Record<HubStage, string> = {
  to_build: "bg-primary-50 text-primary-600",
  accepted: "bg-purple-50 text-purple-700",
  building: "bg-primary-50 text-primary-600",
  // Grey, as in the list: a released Opportunity needs nothing more (chunk 10d).
  released: "bg-background-tertiary text-gray-700",
  not_pursuing: "bg-background-secondary text-typography-700",
  archived: "bg-background-secondary text-typography-700",
};

/** The stage tag beside the code in the header ("Building", blue). */
export const StageTag: React.FC<{ stage: HubStage }> = ({ stage }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${tagTone[stage]}`}
    data-testid="opportunity-stage-tag"
  >
    {stageLabel[stage]}
  </span>
);

const STEPS: HubStage[] = ["to_build", "accepted", "building", "released"];

/**
 * Opportunity → Accepted → Building → Released, the current step filled. Not pursuing and Archived sit off the
 * strip: it greys out and the tag says which.
 */
export const StageStrip: React.FC<{ stage: HubStage }> = ({ stage }) => {
  const at = STEPS.indexOf(stage);
  const off = at < 0;
  return (
    <ol
      className="m-0 flex list-none gap-1 p-0"
      aria-label={p.stage.title}
      data-testid="opportunity-stage-strip"
    >
      {STEPS.map((s, i) => {
        const current = i === at;
        const done = !off && i < at;
        return (
          <li
            key={s}
            aria-current={current ? "step" : undefined}
            className={`flex-1 border-0 border-t-4 border-solid pt-1.5 text-xs ${
              off
                ? "border-border-light text-neutral-400"
                : current
                  ? "border-primary-500 font-semibold text-typography-900"
                  : done
                    ? "border-primary-300 text-typography-700"
                    : "border-border-light text-typography-700"
            }`}
          >
            {p.stage.steps[i]}
          </li>
        );
      })}
    </ol>
  );
};

/** The next twelve months and the current value, for Planned month. */
export const monthOptions = (current: string | null, now = new Date()): string[] => {
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  if (current && !out.includes(current)) out.unshift(current);
  return out;
};

export const monthLabel = (ym: string): string => {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
};

export const SIZES = ["s", "m", "l", "xl", "xxl"];

/**
 * One labelled select on the Details card; read-only text when it can't be changed. It keeps the
 * picked value on screen while it saves (`onChange` resolves false when the save was refused),
 * then says Saved for a moment (audit 12-10 #16).
 */
export const DetailSelect: React.FC<{
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => unknown;
  /** Words after the control ("of 10 open"): the row then reads as one line from the left. */
  after?: string;
}> = ({ id, label, value, options, disabled, readOnly, onChange, after }) => {
  const held = useHeldValue(value);
  return (
    <div className={`flex items-center gap-3 py-1.5 text-base ${after ? "" : "justify-between"}`}>
      <label htmlFor={id} className="text-typography-700">
        {label}
      </label>
      {readOnly ? (
        <span id={id} className="text-typography-900">
          {options.find(o => o.value === value)?.label ?? "—"}
        </span>
      ) : (
        <span className="flex items-center gap-2">
          <SaveState saving={held.saving} saved={held.saved} />
          <span className="max-w-[200px]">
            <Select
              id={id}
              aria-label={label}
              value={held.value || NONE}
              disabled={disabled}
              onValueChange={v => {
                const next = v === NONE ? "" : v;
                void held.hold(next, async () => onChange(next));
              }}
              options={options.map(o => ({ value: o.value || NONE, label: o.label }))}
            />
          </span>
        </span>
      )}
      {after && <span className="text-typography-900">{after}</span>}
    </div>
  );
};
