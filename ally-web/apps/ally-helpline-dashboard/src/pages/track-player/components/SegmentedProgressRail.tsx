import { FC } from "react";

import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";
import { TrackItemStatus } from "@types";

import { FlatTrackItem } from "../useTrackPlayerNavigation";

interface SegmentedProgressRailProps {
  /** Items of the current section (one segment each). */
  sectionItems: FlatTrackItem[];
  /** Id of the item currently open in the player. */
  currentItemId: string;
  /** Jumps the player to a completed item so it can be revisited. */
  onSegmentClick: (itemId: string) => void;
}

/**
 * A one-segment-per-item progress rail for the current section. Completed
 * items fill and are clickable to revisit; the active item is highlighted;
 * the rest are muted and inert — incomplete items can't be skipped to ahead
 * of the player's own completion gating.
 */
export const SegmentedProgressRail: FC<SegmentedProgressRailProps> = ({
  sectionItems,
  currentItemId,
  onSegmentClick,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex w-full items-center">
      {sectionItems.map(({ item }) => {
        const isCompleted = item.status === TrackItemStatus.COMPLETED;
        const isCurrent = item.id === currentItemId;
        const bar = (
          <span
            aria-hidden
            className={`block h-1.5 w-full rounded-ds-full transition-colors duration-300 ${
              isCompleted ? "bg-ds-accent" : isCurrent ? "bg-ds-accent-soft" : "bg-ds-line"
            }`}
          />
        );

        if (isCompleted) {
          return (
            <div key={item.id} className="flex-1 [&>button]:w-full">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onSegmentClick(item.id)}
                aria-label={t("tracks2.player.reviewItem", { title: item.title })}
              >
                {bar}
              </Button>
            </div>
          );
        }

        return (
          <div key={item.id} className="flex h-6 flex-1 items-center px-ds-2" aria-hidden>
            {bar}
          </div>
        );
      })}
    </div>
  );
};
