import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { useGetRoadmapProductGoalsQuery, usePatchRoadmapItemMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapItemDetail, RoadmapItemPatch } from "@types";

import { RemoveBuilderButton } from "./HandoverControls";
import { RoadmapDropdown } from "./RoadmapDropdown";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import { LeadPicker } from "../triage/LeadPicker";
import { useReviewActions } from "../triage/useReviewActions";

/** ISO → "12 Mar 2026"; empty for a missing or unparseable date, so the field is left out. */
export const releaseDateLabel = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

/** A Carbon Dropdown with its label beside it, at the small size the banner uses. */
const SelectField: React.FC<{
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
}> = ({ id, label, value, options, disabled, onChange }) => (
  <div className="flex items-center gap-2">
    <span className="shrink-0 text-xs text-typography-secondary">{label}</span>
    <RoadmapDropdown
      id={id}
      labelText={label}
      hideLabel
      size="sm"
      value={value}
      options={options}
      disabled={disabled}
      onChange={onChange}
      className="w-52"
    />
  </div>
);

/** A fact you can read but not change: a Carbon Tag, "Goal: Actor realism". */
const ReadField: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Tag type="gray" size="md" className="!m-0 max-w-full">
    {label}: {children}
  </Tag>
);

/**
 * What the idea is about, in its banner: Goal and Builder in view, and Remove builder behind a
 * "More" toggle (closed by default, and there only when the builder can be taken off). Each is
 * editable by whoever the server says may change it (`can.editGoal` / `editLead`), plain text for
 * everyone else, and the Released date shows once it is live. Saved the moment a choice is made. A
 * builder nobody may change is named in the people line below, not here. Target month and Size were
 * dropped from the banner on 2026-12-03. Stage is not here: it is the stage strip under the banner.
 */
export const IdeaBannerControls: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapV2.actions;
  const banner = copy.banner;
  const [patch, { isLoading }] = usePatchRoadmapItemMutation();
  const { data: goals } = useGetRoadmapProductGoalsQuery(undefined, {
    skip: !item.can?.editGoal,
  });
  const actions = useReviewActions();
  const breakpoint = useRoadmapBreakpoint();
  const [leadOpen, setLeadOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const save = async (change: RoadmapItemPatch) => {
    try {
      await patch({ code: item.code, patch: change }).unwrap();
    } catch {
      toast.error(copy.editFailed);
    }
  };

  const goalOptions = useMemo(() => {
    const list = (Array.isArray(goals) ? goals : []).map(g => ({ value: g.id, label: g.name }));
    if (item.goal && !list.some(o => o.value === item.goal!.id)) {
      list.unshift({ value: item.goal.id, label: item.goal.name });
    }
    return item.goal ? list : [{ value: "", label: banner.goalNone }, ...list];
  }, [goals, item.goal, banner.goalNone]);

  const released = releaseDateLabel(item.releasedAt);
  // Behind More: taking the builder off. Nothing else is there, so no toggle without it.
  const hasDetails = !!item.can?.unassignLead && !!item.lead;

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={en.roadmapV2.idea.panel}>
      {item.can?.editGoal ? (
        <SelectField
          id={`${item.code}-goal`}
          label={banner.goal}
          value={item.goal?.id ?? ""}
          options={goalOptions}
          disabled={isLoading}
          onChange={value => value && void save({ goalId: value })}
        />
      ) : item.goal ? (
        <ReadField label={banner.goal}>{item.goal.name}</ReadField>
      ) : null}

      {item.can?.editLead ? (
        <>
          <Button
            kind="tertiary"
            size="sm"
            onClick={() => setLeadOpen(true)}
            aria-label={item.lead ? banner.changeLead(item.lead.name) : undefined}
          >
            {banner.lead}: {item.lead?.name ?? banner.leadNone}
          </Button>
          <LeadPicker
            open={leadOpen}
            code={item.code}
            onClose={() => setLeadOpen(false)}
            onPick={lead => actions.pickLead(item.code, lead)}
            sheet={breakpoint === "phone" || breakpoint === "tablet"}
          />
        </>
      ) : null}

      {hasDetails && (
        <Button
          kind="ghost"
          size="sm"
          aria-expanded={detailsOpen}
          aria-controls={`${item.code}-details`}
          onClick={() => setDetailsOpen(open => !open)}
        >
          {banner.details}
          <span aria-hidden className="ml-1">
            {detailsOpen ? "▴" : "▾"}
          </span>
        </Button>
      )}

      {released && <ReadField label={banner.released}>{released}</ReadField>}

      {item.notAgentChecked && (
        <Tag
          type="warm-gray"
          size="md"
          className="!m-0"
          title={en.roadmapV2.review.notAgentCheckedHelp}
        >
          {en.roadmapV2.review.notAgentChecked}
        </Tag>
      )}

      {detailsOpen && (
        <div id={`${item.code}-details`} className="flex w-full flex-wrap items-center gap-2">
          <RemoveBuilderButton item={item} />
        </div>
      )}
    </div>
  );
};
