import React, { useContext } from "react";

import { ReactReduxContext } from "react-redux";

import { CallScreen as SharedCallScreen } from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import { en } from "@constants";

import { CopyRef } from "./CopyRef";
import { useLabPortraitSrc } from "./LabPortrait";

import type { UseRoleplayLabSession } from "./useRoleplayLabSession";

export type { CallPanel } from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call/CallScreen";

/**
 * The signed-in admin's name, for the self tile's initials. Read from the store when there is one
 * (a screen test may render without it), once: it doesn't change during a call.
 */
const useSelfName = (): string => {
  const context = useContext(ReactReduxContext);
  const state = context?.store.getState() as { user?: { user?: { name?: string } | null } };
  return state?.user?.user?.name ?? "";
};

/**
 * The call, in the Lab: the shared call screen (ui-shared) with Behind the scenes (staff see
 * what every agent does) and the run's reference to copy for Claude Code.
 */
export const CallScreen: React.FC<{ lab: UseRoleplayLabSession }> = ({ lab }) => {
  const t = en.roleplayLab;
  const roleplay = lab.roleplay;
  return (
    <SharedCallScreen
      lab={lab}
      portraitSrc={useLabPortraitSrc(roleplay)}
      selfName={useSelfName()}
      showBehindTheScenes
      badge={
        lab.run ? (
          <CopyRef value={lab.run.ref} help={t.runHelp} />
        ) : roleplay?.code ? (
          <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />
        ) : null
      }
    />
  );
};
