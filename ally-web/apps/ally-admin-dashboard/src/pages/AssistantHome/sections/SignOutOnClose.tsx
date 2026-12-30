import React from "react";

import type { AssistantHomeView } from "@types";

import { HOME } from "../copy";
import { Group } from "../fields";
import { SwitchRow } from "../ui/SwitchRow";
import { useHomeField } from "../useHomeField";

const t = HOME.share;

/**
 * RX1 G2 (decision 8): sign people out of the chat page when they close it, so the next person on
 * a shared phone doesn't open their chat. On by default for a Mental health pack assistant.
 */
export const SignOutOnCloseGroup: React.FC<{
  botId: string;
  home: AssistantHomeView;
  disabled: boolean;
}> = ({ botId, home, disabled }) => {
  const field = useHomeField(
    botId,
    "signOutOnClose",
    home.fields.signOutOnClose,
    HOME.saving.failed,
  );
  return (
    <Group title={t.signOutTitle} testId="share-sign-out">
      <SwitchRow
        label={t.signOutLabel}
        hint={t.signOutHint}
        checked={Boolean(field.value)}
        disabled={disabled}
        onChange={on => field.set(on, { now: true })}
      />
      {field.error && (
        <p className="ally-note ally-note--warn" role="alert">
          {field.error}
        </p>
      )}
    </Group>
  );
};
