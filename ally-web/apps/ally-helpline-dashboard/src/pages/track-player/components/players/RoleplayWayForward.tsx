import { FC, useState } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { useGetLatestDebriefPointsQuery, useMoveOnFromRoleplayMutation } from "@api";
import { RoleplayWayForward as WayForward } from "@types";

interface RoleplayWayForwardProps {
  itemId: string;
  scenarioId: number;
  wayForward: WayForward;
  /** Whether the learner's last attempt missed the bar (the panel's reason to show). */
  hasMissedAttempt: boolean;
  /** Called once the next item is unlocked, to take the learner there. */
  onMovedOn: () => void;
  /**
   * Which half to draw: the "work on this" points (above the Start button) or
   * the attempts and "Mark incomplete" (below it, so retrying comes first).
   */
  part: "points" | "attempts";
}

/**
 * The way forward on a practice roleplay the learner keeps missing (OPP-1050):
 *  - before a retry, the "Work on this" points from their last debrief, with
 *    a link to the full debrief;
 *  - how many counted attempts they have made (an attempt counts only with
 *    enough turns, so quick tries cannot skip the roleplay);
 *  - after enough counted attempts, "Mark incomplete and continue", which
 *    unlocks the next item and leaves this one open to pass later.
 */
export const RoleplayWayForward: FC<RoleplayWayForwardProps> = ({
  itemId,
  scenarioId,
  wayForward,
  hasMissedAttempt,
  onMovedOn,
  part,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [moveOn, { isLoading }] = useMoveOnFromRoleplayMutation();
  const { data: points } = useGetLatestDebriefPointsQuery(scenarioId, {
    skip: part !== "points" || !hasMissedAttempt || !scenarioId,
  });

  const workOnThis = points?.workOnThis ?? [];
  const debriefSessionId = wayForward.lastScenarioSessionId;
  const { countedFailedAttempts, attemptsNeeded, minTurnsToCount, canMoveOn, movedOnAt } =
    wayForward;

  if (!hasMissedAttempt && !movedOnAt) return null;

  const confirmMoveOn = async () => {
    setFailed(false);
    try {
      await moveOn({ itemId }).unwrap();
      setConfirming(false);
      onMovedOn();
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="mt-4 flex w-full max-w-sm flex-col gap-3 text-left text-sm text-typography-800">
      {part === "points" && hasMissedAttempt && (workOnThis.length > 0 || debriefSessionId) && (
        <div
          className="rounded-2xl border border-border-light bg-neutral-50 px-4 py-3"
          data-testid="roleplay-work-on-this"
        >
          <p className="font-medium text-typography-900">
            {t("tracks2.roleplay.wayForward.beforeRetry")}
          </p>
          {workOnThis.length > 0 && (
            <ul className="mt-2 flex list-disc flex-col gap-2 pl-5">
              {workOnThis.map(point => (
                <li key={point.lead}>
                  <span className="text-typography-900">{point.lead}</span>
                  {point.trySaying && (
                    <span className="block text-typography-700">
                      {t("tracks2.roleplay.wayForward.trySaying", { text: point.trySaying })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {debriefSessionId && (
            <div className="mt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/simulation-summary/${debriefSessionId}`)}
                data-testid="roleplay-full-debrief"
              >
                {t("tracks2.roleplay.wayForward.fullDebrief")}
              </Button>
            </div>
          )}
        </div>
      )}

      {part !== "attempts" ? null : movedOnAt ? (
        <p
          className="rounded-2xl border border-border-light bg-neutral-50 px-4 py-3"
          data-testid="roleplay-moved-on"
        >
          {t("tracks2.roleplay.wayForward.movedOn")}
        </p>
      ) : (
        <div
          className="rounded-2xl border border-border-light px-4 py-3"
          data-testid="roleplay-attempts"
        >
          <p>
            {t("tracks2.roleplay.wayForward.attempts", {
              count: Math.min(countedFailedAttempts, attemptsNeeded),
              needed: attemptsNeeded,
            })}
          </p>
          <p className="mt-1 text-typography-700">
            {t("tracks2.roleplay.wayForward.attemptRule", {
              turns: minTurnsToCount,
              needed: attemptsNeeded,
            })}
          </p>
          {canMoveOn &&
            (confirming ? (
              <div className="mt-3" data-testid="roleplay-move-on-confirm">
                <p className="text-typography-900">{t("tracks2.roleplay.wayForward.confirm")}</p>
                <div className="mt-2 flex gap-2">
                  <Button variant="primary" size="sm" disabled={isLoading} onClick={confirmMoveOn}>
                    {t("tracks2.roleplay.wayForward.confirmYes")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                    {t("tracks2.roleplay.wayForward.cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirming(true)}
                  data-testid="roleplay-move-on"
                >
                  {t("tracks2.roleplay.wayForward.moveOn")}
                </Button>
              </div>
            ))}
          {failed && (
            <p className="mt-2 text-danger-700" role="alert">
              {t("tracks2.roleplay.wayForward.failed")}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
