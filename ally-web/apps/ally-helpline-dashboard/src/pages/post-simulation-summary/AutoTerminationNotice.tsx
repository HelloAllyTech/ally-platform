import { FC } from "react";

import { useTranslation } from "react-i18next";

const OUTCOMES = ["GOAL", "TIME", "CLIENT", "RULE"] as const;
type Outcome = (typeof OUTCOMES)[number];

interface AutoTerminationNoticeProps {
  endReason?: string | null;
  /** `metadata.terminationOutcome` from the session, as the server worked it out. */
  outcome?: unknown;
}

/**
 * Says why the call stopped when one of the roleplay's ending rules ended it,
 * instead of the call just going quiet and landing here (OPP-1051, Allen
 * pilot). The rule's own name is written for trainers and never shown; the
 * server reduces it to one of four plain outcomes.
 */
export const AutoTerminationNotice: FC<AutoTerminationNoticeProps> = ({ endReason, outcome }) => {
  const { t } = useTranslation();
  if (endReason !== "AUTO_TERMINATED") return null;
  const key: Outcome = OUTCOMES.includes(outcome as Outcome) ? (outcome as Outcome) : "RULE";
  return (
    <div
      className="w-full rounded-xl border border-border-light bg-white px-4 py-3 text-sm text-typography-800"
      role="status"
      data-testid="auto-termination-notice"
    >
      <p className="font-medium text-typography-900">{t("postSim.autoTerminated.title")}</p>
      <p className="mt-1">{t(`postSim.autoTerminated.${key}`)}</p>
    </div>
  );
};
