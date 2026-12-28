import { FC, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Dialog } from "@ally-ui-mono/design-system";

import { tourStepKeys } from "./tours";
import { useLearnerTour } from "./useLearnerTour";
import { DesignSystemV2Scope } from "../../design-system-v2/DesignSystemV2Scope";

/**
 * A short first-time tour (OPP-0508): a few cards with Back / Next, Skip and
 * Done. Renders nothing unless this learner has not seen `tourKey` yet.
 * Skip, ✕ and Escape count as seen, like Done.
 */
export const LearnerTour: FC<{ tourKey: string | null }> = ({ tourKey }) => {
  const { t } = useTranslation();
  const { open, close } = useLearnerTour(tourKey);
  const [index, setIndex] = useState(0);

  // A new tour (the next item is a different kind) starts on its first card.
  useEffect(() => setIndex(0), [tourKey]);

  const steps = tourKey ? tourStepKeys(tourKey) : null;
  if (!open || !steps?.length) return null;

  const step = steps[Math.min(index, steps.length - 1)];
  const isFirst = index === 0;
  const isLast = index >= steps.length - 1;

  // The scope loads the library's tokens, which this app loads only on demand.
  return (
    <DesignSystemV2Scope>
      <Dialog
        open
        onOpenChange={next => {
          if (!next) close();
        }}
        size="sm"
        title={t(`${step}.title`)}
        closeLabel={t("learnerTour.skip")}
        footer={
          <>
            {!isLast && (
              <Button variant="ghost" onClick={close} data-testid="learner-tour-skip">
                {t("learnerTour.skip")}
              </Button>
            )}
            {!isFirst && (
              <Button variant="secondary" onClick={() => setIndex(index - 1)}>
                {t("learnerTour.back")}
              </Button>
            )}
            <Button
              variant="primary"
              data-testid="learner-tour-next"
              onClick={isLast ? close : () => setIndex(index + 1)}
            >
              {isLast ? t("learnerTour.done") : t("learnerTour.next")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-ds-4" data-testid="learner-tour">
          <p className="ds-type-body">{t(`${step}.body`)}</p>
          {steps.length > 1 && (
            <p className="ds-type-caption text-ds-muted" aria-live="polite">
              {t("learnerTour.stepOf", { current: index + 1, total: steps.length })}
            </p>
          )}
        </div>
      </Dialog>
    </DesignSystemV2Scope>
  );
};
