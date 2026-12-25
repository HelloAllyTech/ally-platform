import { FC } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { RowButton } from "@ally-ui-mono/design-system";
import { ArrowRight } from "@assets";
import { TrackRoleplaySessionFeedback } from "@types";

import { sessionResultsRoute } from "../../lab-roleplay/labRoleplay";

interface RoleplaySessionRowProps {
  session: TrackRoleplaySessionFeedback;
}

/**
 * One evaluated (or pending) roleplay attempt. Deep-links out to the
 * existing Post-Simulation Summary page rather than re-rendering
 * evaluationMarkdown here.
 */
export const RoleplaySessionRow: FC<RoleplaySessionRowProps> = ({ session }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const formattedDate = session.occurredAt
    ? new Date(session.occurredAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <RowButton
      onClick={() =>
        navigate(sessionResultsRoute(session.scenarioSessionId, !!session.isLabRoleplay))
      }
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-typography-900">
          {session.trackItemTitle ?? t("tracks2.progressDashboard.untitledSession")}
        </p>
        <p className="text-xs text-typography-700">
          {session.compositeScore !== null
            ? t("tracks2.progressDashboard.sessionScore", { score: session.compositeScore })
            : session.isLabRoleplay
              ? // A Lab call has no later evaluation: no score means the assessment hides it.
                t("postSim.assessmentSubmitted.title")
              : t("tracks2.progressDashboard.sessionPending")}
          {formattedDate ? ` · ${formattedDate}` : ""}
        </p>
      </div>
      <ArrowRight />
    </RowButton>
  );
};
