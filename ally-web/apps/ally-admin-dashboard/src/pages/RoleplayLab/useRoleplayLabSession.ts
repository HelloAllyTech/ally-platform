import { useCallback } from "react";

import { Room } from "livekit-client";

import {
  useLabCallSession,
  type LabStartOptions,
  type UseLabCallSession,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import { useStartRoleplayLabSessionMutation, type RoleplayLabRoleplay } from "@api";
import { LIVEKIT_CONFIG } from "@constants";

export {
  AGENT_JOIN_TIMEOUT_MS,
  AGENT_STATE_ATTRIBUTE,
  type LabError,
  type LabPhase,
  type LabStartOptions,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";

export type UseRoleplayLabSession = UseLabCallSession<RoleplayLabRoleplay>;

/**
 * One Roleplay Lab session in the tab: the shared call session (ui-shared), started through the
 * Lab's own route (a run, `LAB-001-R12`, and a `lab-` room in the voice staff chose).
 */
export const useRoleplayLabSession = ({
  createRoom = () => new Room(LIVEKIT_CONFIG),
}: { createRoom?: () => Room } = {}): UseRoleplayLabSession => {
  const [startLabSession] = useStartRoleplayLabSessionMutation();
  const startSession = useCallback(
    async (roleplay: RoleplayLabRoleplay, options: LabStartOptions) => {
      const session = await startLabSession({
        roleplayId: roleplay.id,
        language: options.language,
      }).unwrap();
      return {
        token: session.token,
        serverUrl: session.serverUrl,
        roleplay: session.roleplay,
        run: session.runId ? { id: session.runId, ref: session.runRef } : null,
      };
    },
    [startLabSession],
  );
  return useLabCallSession<RoleplayLabRoleplay>({ startSession, createRoom });
};
