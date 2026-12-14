import React from "react";

import { JoinScreen as SharedJoinScreen } from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import type { RoleplayLabRoleplay } from "@api";
import { en } from "@constants";

import { CopyRef } from "./CopyRef";
import { useLabPortraitSrc } from "./LabPortrait";

import type { LabError } from "./useRoleplayLabSession";

export { MicMeter } from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call/JoinScreen";

/**
 * Before the call, in the Lab: the shared join screen (ui-shared), with the roleplay's code to
 * copy for Claude Code and the portrait fetched with the admin's token.
 */
export const JoinScreen: React.FC<{
  roleplay: RoleplayLabRoleplay;
  error: LabError | null;
  onJoin: (microphoneId?: string) => void;
  onCancel: () => void;
}> = ({ roleplay, ...rest }) => (
  <SharedJoinScreen
    roleplay={roleplay}
    portraitSrc={useLabPortraitSrc(roleplay)}
    badge={
      roleplay.code ? (
        <CopyRef value={roleplay.code} help={en.roleplayLab.codeHelp(roleplay.code)} />
      ) : null
    }
    {...rest}
  />
);
