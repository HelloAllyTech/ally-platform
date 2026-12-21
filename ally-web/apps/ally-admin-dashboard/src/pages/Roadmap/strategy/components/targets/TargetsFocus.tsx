import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import { useSetStrategyTargetsFocusMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Select } from "@components/design-system-v2/adapters/Controls";
import type { StrategyTargetFocus, StrategyTargetsSummary } from "@types";
import { getErrorMessage } from "@utils";

import { InfoTip } from "../../../../../components/ally-guide/InfoTip";
import { copy } from "../../copy";
import { focusFormOf, focusLabel, focusOfForm, sameFocus, type FocusForm } from "../../targets";

const t = copy.targets;

/**
 * The segment to research first (api.md `PUT /targets/focus`). The agent's suggestion, when it has
 * one, is a single click; otherwise the owner picks a type, region and whether they train
 * counsellors. At least one must be picked (the backend reads an all-Any focus as no focus, since
 * research takes one segment at a time); a field left on Any matches everything in it. "Stop
 * researching" clears the focus but keeps the list.
 */
export const TargetsFocus: React.FC<{ summary: StrategyTargetsSummary }> = ({ summary }) => {
  const [setFocus, { isLoading: saving }] = useSetStrategyTargetsFocusMutation();
  const [form, setForm] = useState<FocusForm>(() => focusFormOf(summary.focus));

  // A focus saved elsewhere (another tab, the suggestion button) resets the picker.
  useEffect(() => {
    setForm(focusFormOf(summary.focus));
  }, [summary.focus]);

  const save = async (focus: StrategyTargetFocus | null, message: string) => {
    try {
      await setFocus({ focus }).unwrap();
      toast.success(message);
    } catch (error) {
      toast.error(getErrorMessage(error, t.focusFailed));
    }
  };

  const picked = focusOfForm(form);
  const unchanged = summary.focus !== null && sameFocus(picked, summary.focus);
  const nothingPicked = !picked.orgType && !picked.region && !picked.trainsCounsellors;
  const recommendation = summary.recommendation;
  const suggestion: StrategyTargetFocus | null = recommendation
    ? {
        ...(recommendation.orgType ? { orgType: recommendation.orgType } : {}),
        ...(recommendation.region ? { region: recommendation.region } : {}),
        ...(recommendation.trainsCounsellors
          ? { trainsCounsellors: recommendation.trainsCounsellors }
          : {}),
      }
    : null;
  const suggestionInUse = Boolean(suggestion && sameFocus(suggestion, summary.focus));

  return (
    <section aria-labelledby="strategy-targets-focus" className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h3 id="strategy-targets-focus" className="m-0 text-base font-semibold text-typography-900">
          {t.focus}
        </h3>
        <InfoTip label={t.focusTip} ariaLabel="About the focus segment" />
      </div>
      <p className="m-0 text-sm text-typography-800">
        {summary.focus ? t.focusNow(focusLabel(summary.focus), summary.focusCount) : t.focusNone}
      </p>

      {recommendation && suggestion && !suggestionInUse && (
        <div className="flex max-w-2xl flex-col gap-2 rounded border border-primary-200 bg-primary-50 p-3 text-sm">
          <p className="m-0 font-medium text-typography-900">
            {t.suggestion}: {focusLabel(suggestion)}
          </p>
          <p className="m-0 text-typography-700">{t.suggestionCount(recommendation.count)}</p>
          {recommendation.reason && (
            <p className="m-0 text-typography-800">{recommendation.reason}</p>
          )}
          <div>
            <Button size="sm" disabled={saving} onClick={() => void save(suggestion, t.focusSaved)}>
              {t.useSuggestion}
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Select
          id="strategy-targets-focus-type"
          labelText={t.typeLabel}
          value={form.orgType}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setForm(f => ({ ...f, orgType: e.target.value as FocusForm["orgType"] }))
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.orgType).map(([key, label]) => (
            <SelectItem key={key} value={key} text={label} />
          ))}
        </Select>
        <Select
          id="strategy-targets-focus-region"
          labelText={t.regionLabel}
          value={form.region}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setForm(f => ({ ...f, region: e.target.value as FocusForm["region"] }))
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.region)
            .filter(([key]) => key !== "unknown")
            .map(([key, label]) => (
              <SelectItem key={key} value={key} text={label} />
            ))}
        </Select>
        <Select
          id="strategy-targets-focus-trains"
          labelText={t.trainsLabel}
          value={form.trainsCounsellors}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setForm(f => ({
              ...f,
              trainsCounsellors: e.target.value as FocusForm["trainsCounsellors"],
            }))
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.trains).map(([key, label]) => (
            <SelectItem key={key} value={key} text={label} />
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={saving || unchanged || nothingPicked}
          onClick={() => void save(picked, t.focusSaved)}
        >
          {t.saveFocus}
        </Button>
        {summary.focus && (
          <Button
            kind="ghost"
            size="sm"
            disabled={saving}
            onClick={() => void save(null, t.focusCleared)}
          >
            {t.clearFocus}
          </Button>
        )}
      </div>
      {nothingPicked && <p className="m-0 text-xs text-typography-600">{t.focusPickOne}</p>}
    </section>
  );
};
