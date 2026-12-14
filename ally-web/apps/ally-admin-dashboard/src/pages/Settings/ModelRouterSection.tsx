import React from "react";

import { toast } from "sonner";

import { CarbonToggle, InlineNotification, SkeletonText } from "@ally-ui-mono/ui-shared";
import { useGetModelRouterSettingsQuery, useUpdateModelRouterSettingsMutation } from "@api";
import { en } from "@constants";

/**
 * MESH1: the model router's emergency switch. On, every good bot call that would go through
 * OpenRouter goes straight to its vendor instead (Ally's own keys). Saves on its own, like the
 * validated-turn switches: a kill switch that waits for a Save button is one step too many.
 */
export const ModelRouterSection: React.FC = () => {
  const strings = en.settings.aiModels;
  const { data, isLoading, isError } = useGetModelRouterSettingsQuery();
  const [update, { isLoading: isSaving }] = useUpdateModelRouterSettingsMutation();

  const handleToggle = async (on: boolean) => {
    try {
      await update({ sendAllDirect: on }).unwrap();
      toast.success(strings.modelRouterSaved(on));
    } catch {
      toast.error(strings.modelRouterSaveFailed);
    }
  };

  return (
    <section
      className="mt-4 rounded-md border border-border-light p-4"
      data-testid="settings-model-router"
    >
      <h3 className="text-base font-secondary text-typography-900">{strings.modelRouterHeading}</h3>
      <p className="pt-1 text-xs text-typography-500">{strings.modelRouterHelp}</p>

      {isError && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title={strings.modelRouterLoadFailed}
        />
      )}

      {isLoading ? (
        <SkeletonText paragraph lineCount={2} className="mt-3" />
      ) : (
        data && (
          <div className="relative mt-3 flex flex-col gap-2">
            <p className="text-sm text-typography-700">
              {data.routerEnabled
                ? strings.modelRouterOn(data.jobsOn.length)
                : strings.modelRouterOff}
            </p>
            <CarbonToggle
              id="settings-model-router-send-all-direct"
              labelText={strings.modelRouterSwitch}
              size="sm"
              toggled={data.sendAllDirect}
              disabled={isSaving}
              onToggle={(checked: boolean) => void handleToggle(checked)}
            />
            {data.updatedAt && (
              <p className="text-xs text-typography-500">
                {strings.modelRouterChanged(new Date(data.updatedAt).toLocaleString("en-GB"))}
              </p>
            )}
          </div>
        )
      )}
    </section>
  );
};
