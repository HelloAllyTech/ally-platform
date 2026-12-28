import React, { useEffect, useRef } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useGetRoleplayInterviewStagesQuery } from "@api";
import { en } from "@constants";

import { StagesReportView } from "../course-copilot/StagesPanel";

export interface RoleplayStagesPanelProps {
  sessionId: string;
  /** True while a turn streams; the report reloads when it ends. */
  busy?: boolean;
}

/**
 * Platform admins: the Roleplay Agent's stages for this chat (interview stages, plan, build,
 * review and publish), each with what code checked and why it passed or is waiting. Course
 * Copilot's Stages tab for one roleplay; the backend computes it with the agent's own checks.
 */
export const RoleplayStagesPanel: React.FC<RoleplayStagesPanelProps> = ({
  sessionId,
  busy = false,
}) => {
  const strings = en.courseCopilotPane.stages;
  const { data, isLoading, isError, refetch } = useGetRoleplayInterviewStagesQuery(sessionId, {
    refetchOnMountOrArgChange: true,
  });
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) refetch();
    wasBusy.current = busy;
  }, [busy, refetch]);

  if (isLoading) return <p className="p-4 text-sm text-typography-600">{strings.loading}</p>;
  if (isError || !data) {
    return (
      <div className="p-4 text-sm">
        <p className="text-red-700">{strings.error}</p>
        <div className="mt-2">
          <Button variant="link" size="sm" onClick={() => refetch()}>
            {strings.retry}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <StagesReportView
      report={data}
      intro={en.roleplayInterview.stagesTab.intro}
      notStaged={en.roleplayInterview.stagesTab.notStaged}
      testId="roleplay-interview-stages"
    />
  );
};
