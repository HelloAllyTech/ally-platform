import { FC } from "react";

import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";
import { ArrowLeft, ArrowRight } from "@assets";

interface PlayerBottomNavProps {
  hasPrev: boolean;
  hasNext: boolean;
  /** Whether the current item's completion gate is satisfied. */
  canAdvance: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** True on the very last item — the Next button becomes "Finish". */
  isLastItem: boolean;
}

/**
 * Bottom navigation for the player: Prev on the left, Next on the right.
 * Next is disabled until the item reports completion, then pulses to draw
 * the eye.
 */
export const PlayerBottomNav: FC<PlayerBottomNavProps> = ({
  hasPrev,
  hasNext,
  canAdvance,
  onPrev,
  onNext,
  isLastItem,
}) => {
  const { t } = useTranslation();
  const nextDisabled = !canAdvance || (!hasNext && !isLastItem);
  const nextLabel = isLastItem ? t("tracks2.player.finish") : t("tracks2.player.next");

  return (
    <footer className="flex-shrink-0 border-t border-ds-line bg-ds-surface px-4 py-3 sm:px-6">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <Button
          variant="secondary"
          onClick={onPrev}
          disabled={!hasPrev}
          icon={<ArrowLeft className="h-4 w-4" />}
        >
          {t("tracks2.player.prev")}
        </Button>

        <motion.div
          key={canAdvance ? "enabled" : "disabled"}
          animate={
            canAdvance
              ? { scale: [1, 1.06, 1], transition: { duration: 0.4, ease: "easeOut" } }
              : { scale: 1 }
          }
        >
          <Button onClick={onNext} disabled={nextDisabled}>
            {nextLabel}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </motion.div>
      </div>
    </footer>
  );
};
