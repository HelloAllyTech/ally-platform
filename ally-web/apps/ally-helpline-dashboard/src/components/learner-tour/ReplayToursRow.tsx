import { FC } from "react";

import { RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { RowButton } from "@ally-ui-mono/design-system";
import { useResetLearnerToursMutation } from "@api";
import { ROUTES } from "@constants";

/**
 * "Replay the tours" in the profile menu (OPP-0508): forgets which tours this
 * learner has seen and takes them to Learn, where the welcome tour opens.
 * Each course item's tour shows again the next time they open one.
 */
export const ReplayToursRow: FC<{ onDone?: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [resetTours, { isLoading }] = useResetLearnerToursMutation();

  return (
    <RowButton
      data-testid="replay-tours"
      disabled={isLoading}
      onClick={async () => {
        try {
          await resetTours().unwrap();
          onDone?.();
          navigate(ROUTES.LEARN);
        } catch {
          // Nothing changed; the row stays for another try.
        }
      }}
    >
      <RotateCcw aria-hidden className="h-4 w-4" />
      {t("learnerTour.replay")}
    </RowButton>
  );
};
