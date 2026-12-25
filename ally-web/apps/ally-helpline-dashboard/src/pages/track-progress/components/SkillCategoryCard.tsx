import { FC } from "react";

import { useTranslation } from "react-i18next";

import { CustomCircularProgress } from "@components";
import { TrackSkillCategoryFeedback } from "@types";

interface SkillCategoryCardProps {
  skill: TrackSkillCategoryFeedback;
}

const BADGE_CLASSES: Record<TrackSkillCategoryFeedback["classification"], string> = {
  demonstrated: "bg-success-50 text-success-800",
  needs_practice: "bg-warning-50 text-warning-700",
  insufficient_data: "bg-neutral-100 text-typography-700",
};

// CustomCircularProgress takes a raw stroke colour, so pass the semantic token variables.
const RING_COLOR: Record<TrackSkillCategoryFeedback["classification"], string> = {
  demonstrated: "var(--ds-success)",
  needs_practice: "var(--ds-warning)",
  insufficient_data: "var(--ds-line-strong)",
};

/** One skill category's rollup: label, ring, and a classification badge. */
export const SkillCategoryCard: FC<SkillCategoryCardProps> = ({ skill }) => {
  const { t } = useTranslation();
  const isInsufficient = skill.classification === "insufficient_data";

  return (
    <div className="flex items-center gap-3 rounded-xl border border-border-light p-3">
      <div className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center">
        <div className="absolute inset-0 [&_svg]:!h-full [&_svg]:!w-full">
          <CustomCircularProgress
            value={isInsufficient ? 0 : (skill.averagePercentage ?? 0)}
            color={RING_COLOR[skill.classification]}
          />
        </div>
        {!isInsufficient && (
          <span className="ds-type-caption font-semibold text-typography-900">
            {skill.averagePercentage}%
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-typography-900">{skill.category}</p>
        <span
          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_CLASSES[skill.classification]}`}
        >
          {t(`tracks2.progressDashboard.classification.${skill.classification}`)}
        </span>
      </div>
    </div>
  );
};
