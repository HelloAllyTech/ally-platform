import { FC } from "react";

import { useTranslation } from "react-i18next";

import { TrackLabSkillFeedback } from "@types";

interface LabSkillCardProps {
  skill: TrackLabSkillFeedback;
}

const BADGE_CLASSES: Record<TrackLabSkillFeedback["classification"], string> = {
  demonstrated: "bg-success-50 text-success-800",
  needs_practice: "bg-warning-50 text-warning-700",
  insufficient_data: "bg-neutral-100 text-typography-700",
};

/**
 * One Roleplay Lab skill across the learner's Lab calls in this course. The Lab rates a skill as a
 * level from 1 to 4, so it reads as a level, never as a percentage beside the judged categories.
 * Like those, the average waits for enough calls; the last call's level is shown either way, since
 * it is what the learner was told on the Lab results screen.
 */
export const LabSkillCard: FC<LabSkillCardProps> = ({ skill }) => {
  const { t } = useTranslation();
  const isInsufficient = skill.classification === "insufficient_data";

  const details = [
    isInsufficient
      ? null
      : t("tracks2.progressDashboard.labSkillLevel", { level: skill.averageLevel }),
    skill.latestLevelName
      ? t("tracks2.progressDashboard.labSkillLatest", { levelName: skill.latestLevelName })
      : null,
    t("tracks2.progressDashboard.labSkillCalls", { count: skill.sampleSize }),
  ].filter(Boolean);

  return (
    <div
      className="flex items-start justify-between gap-3 rounded-xl border border-border-light p-3"
      data-testid="lab-skill-card"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-typography-900">{skill.name}</p>
        <p className="mt-1 text-xs text-typography-700">{details.join(" · ")}</p>
      </div>
      <span
        className={`inline-block flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_CLASSES[skill.classification]}`}
      >
        {t(`tracks2.progressDashboard.classification.${skill.classification}`)}
      </span>
    </div>
  );
};
