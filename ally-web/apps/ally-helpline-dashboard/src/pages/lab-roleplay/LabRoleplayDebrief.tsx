import React from "react";

import { useGetLearnerDebriefQuery } from "@api";
import { DebriefTab } from "@components/debrief-tab";

/**
 * The debrief on a Lab roleplay's results screen, under the score and skills report: the debrief
 * engine's own view of the session (`GET /v1/debriefs/sessions/:id`), in its own states and cards
 * — working while it is written (a minute or two), then the debrief, with Ask Ally, support lines
 * and the rest as after any roleplay. Nothing shows until the first answer arrives, so the screen
 * never flashes "no debrief" while it is on its way.
 */
export const LabRoleplayDebrief: React.FC<{ sessionId: string }> = ({ sessionId }) => {
  const { isLoading } = useGetLearnerDebriefQuery(sessionId, { skip: !sessionId });
  if (!sessionId || isLoading) return null;
  return (
    <section aria-label="Debrief" data-testid="lab-roleplay-debrief" className="flex flex-col">
      <DebriefTab sessionId={sessionId} />
    </section>
  );
};
