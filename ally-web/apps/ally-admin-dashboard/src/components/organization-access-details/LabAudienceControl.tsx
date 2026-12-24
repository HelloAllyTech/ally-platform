import React, { useState } from "react";

import {
  Button as DsButton,
  RadioGroup,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import {
  useGetCohortsQuery,
  useSetRoleplayLabReleaseAudienceMutation,
  type RoleplayLabAudience,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Checkbox } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import {
  audienceInput,
  audienceState,
  audienceSummary,
  UNASSIGNED_GROUP_ID,
  type AudienceChoice,
} from "../../pages/RoleplayLab/labReleases";

interface LabAudienceControlProps {
  scenarioId: number;
  tenantId: string;
  title: string;
  audience: RoleplayLabAudience | null;
}

/**
 * Who in one organization sees a released Lab roleplay: nobody yet (how it arrives), everyone, or
 * some groups (the Unassigned bucket included). Unlike other content, "no groups picked" means
 * nobody, so the control says so instead of showing "Everyone". Staff only.
 */
export const LabAudienceControl: React.FC<LabAudienceControlProps> = ({
  scenarioId,
  tenantId,
  title,
  audience,
}) => {
  const t = en.roleplayLabRelease.audience;
  const [editing, setEditing] = useState(false);
  const initial = audienceState(audience);
  const [choice, setChoice] = useState<AudienceChoice>(initial.choice);
  const [groupIds, setGroupIds] = useState<string[]>(initial.groupIds);
  const [error, setError] = useState<string | null>(null);
  const { data: cohortData } = useGetCohortsQuery({ tenantId }, { skip: !editing || !tenantId });
  const [save, saving] = useSetRoleplayLabReleaseAudienceMutation();
  const cohorts = cohortData?.data ?? [];
  const realGroups = cohorts.filter(c => !c.isUnassignedBucket);

  if (!editing) {
    return (
      <span className="inline-flex items-center gap-2 text-sm">
        <span className={audience?.kind === "hidden" || !audience ? "text-typography-500" : ""}>
          {audienceSummary(audience)}
        </span>
        <Button
          kind="ghost"
          size="sm"
          aria-label={`${t.label}: ${title}`}
          onClick={() => {
            const state = audienceState(audience);
            setChoice(state.choice);
            setGroupIds(state.groupIds);
            setEditing(true);
          }}
        >
          {en.roleplayLabRelease.whoSees}
        </Button>
      </span>
    );
  }

  const submit = async () => {
    setError(null);
    try {
      await save({ scenarioId, tenantId, ...audienceInput(choice, groupIds) }).unwrap();
      setEditing(false);
    } catch {
      setError(t.failed);
    }
  };

  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-border-light p-3">
      <legend className="flex items-center gap-1 px-1 text-xs text-typography-500">
        {t.label}
        <TooltipProvider>
          <Tooltip label={t.help}>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              icon={<TooltipIcon />}
              aria-label={t.help}
            />
          </Tooltip>
        </TooltipProvider>
      </legend>
      <RadioGroup
        label={t.label}
        value={choice}
        onValueChange={value => setChoice(value as AudienceChoice)}
        options={[
          { value: "hidden", label: t.hidden },
          { value: "everyone", label: t.everyone },
          { value: "groups", label: t.groups },
        ]}
      />
      {choice === "groups" ? (
        realGroups.length === 0 && cohorts.length > 0 ? (
          <p className="text-xs text-typography-500">{t.noGroups}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {cohorts.map(cohort => {
              const id = cohort.isUnassignedBucket ? UNASSIGNED_GROUP_ID : cohort.id;
              return (
                <Checkbox
                  key={id}
                  id={`lab-audience-${scenarioId}-${tenantId}-${id}`}
                  labelText={cohort.name}
                  checked={groupIds.includes(id)}
                  onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                    setGroupIds(prev =>
                      checked ? [...prev, id] : prev.filter(existing => existing !== id),
                    )
                  }
                />
              );
            })}
          </div>
        )
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button kind="primary" size="sm" disabled={saving.isLoading} onClick={submit}>
          {saving.isLoading ? en.roleplayLabRelease.saving : en.roleplayLabRelease.save}
        </Button>
        <Button
          kind="ghost"
          size="sm"
          disabled={saving.isLoading}
          onClick={() => setEditing(false)}
        >
          {en.roleplayLabRelease.cancel}
        </Button>
      </div>
    </fieldset>
  );
};
