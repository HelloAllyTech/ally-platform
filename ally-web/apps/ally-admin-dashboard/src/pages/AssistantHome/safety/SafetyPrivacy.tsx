import React from "react";

import { CrisisNumbers } from "./CrisisNumbers";
import { SafetyPrivacyFields } from "./SafetyFields";
import { useSafetySettings } from "./useSafetySettings";
import { SAFETY_PRIVACY_COPY as C } from "../copy/safetyPrivacy";
import { Group } from "../fields";

/** Settings → Safety and privacy: reads and writes the chatbot's stored settings. */
export const SafetyPrivacy: React.FC<{ botId: string; canEdit: boolean; careTeam?: boolean }> = ({
  botId,
  canEdit,
  careTeam = false,
}) => {
  const settings = useSafetySettings(botId);
  return (
    <>
      <CrisisNumbers botId={botId} />
      <Group title={C.title} hint={C.hint} testId="settings-safety-privacy" block="safety">
        {settings.failed ? (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {C.saveFailed}
          </p>
        ) : (
          <SafetyPrivacyFields
            values={settings.values}
            disabled={!canEdit}
            save={settings.save}
            careTeam={careTeam}
            safeguarding={settings.riskPolicyV2}
          />
        )}
      </Group>
    </>
  );
};
