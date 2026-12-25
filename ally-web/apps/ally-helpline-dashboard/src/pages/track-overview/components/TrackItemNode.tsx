import { FC } from "react";

import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { Button, RowButton } from "@ally-ui-mono/design-system";
import { Lock, TickGreenBackground } from "@assets";
import { TrackTypeIcon, formatTrackBlocker, getTrackItemMeta } from "@components";
import { buildTrackItemRoute } from "@constants";
import { TrackBlocker, TrackDetailItem, TrackItemStatus } from "@types";

interface TrackItemNodeProps {
  item: TrackDetailItem;
  index: number;
  isNext: boolean;
  onClick: (item: TrackDetailItem) => void;
}

const nodeCircleStyles: Record<TrackItemStatus, string> = {
  [TrackItemStatus.COMPLETED]: "bg-primary-500 text-white border-primary-500",
  [TrackItemStatus.UNLOCKED]: "bg-white text-primary-600 border-primary-500",
  [TrackItemStatus.LOCKED]: "bg-neutral-100 text-typography-400 border-border-light",
};

const StateChip: FC<{ item: TrackDetailItem; isNext: boolean }> = ({ item, isNext }) => {
  const { t } = useTranslation();

  if (item.status === TrackItemStatus.COMPLETED) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-success-800 max-md:shrink-0 max-md:whitespace-nowrap">
        <TickGreenBackground className="w-4 h-4" />
        {t("tracks2.status.completed")}
      </span>
    );
  }
  if (item.status === TrackItemStatus.UNLOCKED && item.wayForward?.movedOnAt) {
    return (
      <span
        className="px-2 py-[2px] text-xs font-semibold rounded-full bg-neutral-100 text-typography-700 max-md:shrink-0 max-md:whitespace-nowrap"
        data-testid="track-item-marked-incomplete"
      >
        {t("tracks2.status.markedIncomplete")}
      </span>
    );
  }
  if (item.status === TrackItemStatus.UNLOCKED && item.startedAt) {
    return (
      <span className="px-2 py-[2px] text-xs font-semibold rounded-full bg-warning-50 text-warning-800 max-md:shrink-0 max-md:whitespace-nowrap">
        {t("tracks2.status.inProgress")}
      </span>
    );
  }
  if (item.status === TrackItemStatus.UNLOCKED && isNext) {
    return (
      <span className="px-2 py-[2px] text-xs font-semibold rounded-full bg-primary-100 text-primary-700 max-md:shrink-0 max-md:whitespace-nowrap">
        {t("common.next")}
      </span>
    );
  }
  return null;
};

/**
 * What is blocking the first locked item, plus a link to the blocking item
 * when the learner can act on it. Only mounted when the server sent `blockedBy`.
 */
const BlockerReason: FC<{ blocker: TrackBlocker }> = ({ blocker }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { trackId } = useParams<{ trackId: string }>();
  const lines = formatTrackBlocker(blocker, t, i18n.language);
  const showLink = blocker.action !== "NONE" && Boolean(trackId);

  return (
    <span className="mt-0.5 flex flex-col gap-0.5 text-xs text-typography-700">
      {lines.map(line => (
        <span key={line} className="break-words">
          {line}
        </span>
      ))}
      {showLink && (
        <span className="self-start">
          <Button
            variant="link"
            size="sm"
            onClick={e => {
              e.stopPropagation();
              navigate(buildTrackItemRoute(trackId as string, blocker.itemId));
            }}
          >
            {blocker.action === "RETRY"
              ? t("tracks2.blocker.tryAgain")
              : t("tracks2.blocker.goToItem")}
          </Button>
        </span>
      )}
    </span>
  );
};

/**
 * A single item node row on the journey map. Locked nodes are dimmed with a
 * lock icon and an always-visible reason line; the current/next item gets a
 * ring highlight; unlocked/completed nodes open the player.
 */
export const TrackItemNode: FC<TrackItemNodeProps> = ({ item, index, isNext, onClick }) => {
  const { t } = useTranslation();
  const isLocked = item.status === TrackItemStatus.LOCKED;
  const isCurrent = isNext || (item.status === TrackItemStatus.UNLOCKED && Boolean(item.startedAt));

  const handleClick = () => {
    if (!isLocked) onClick(item);
  };

  const content = (
    <span className="flex w-full items-center gap-3 sm:gap-4">
      {/* Node circle with the type icon */}
      <span
        className={`flex h-10 w-10 sm:h-11 sm:w-11 flex-shrink-0 items-center justify-center rounded-full border-2 ${
          nodeCircleStyles[item.status]
        }`}
      >
        {isLocked ? <Lock className="w-4 h-4" /> : <TrackTypeIcon type={item.type} />}
      </span>

      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate text-base font-medium text-typography-900 max-md:line-clamp-2 max-md:whitespace-normal max-md:break-words max-md:leading-snug">
            {item.title}
          </span>
          <StateChip item={item} isNext={isNext} />
        </span>
        <span className="text-xs text-typography-700">{getTrackItemMeta(item, t)}</span>
        {/* A component the trainer could not localise — say so on the card
            rather than surprising the learner once it opens. */}
        {item.languageFallbackReason && (
          <span className="mt-0.5 text-xs text-typography-500">
            {t(`tracks2.language.fallback.${item.languageFallbackReason}`)}
          </span>
        )}
        {/* Always-visible reason, not hover-only, so it reaches touch and screen-reader users too. */}
        {isLocked &&
          (item.blockedBy ? (
            <BlockerReason blocker={item.blockedBy} />
          ) : (
            <span className="mt-0.5 text-xs text-typography-400">{t("tracks2.lockedTooltip")}</span>
          ))}
      </span>
    </span>
  );

  const baseClasses =
    "relative flex w-full items-center rounded-ds-card border transition-all duration-200";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.4) }}
      className={`relative flex ${index % 2 === 1 ? "sm:pl-8" : "sm:pl-0"}`}
    >
      {isLocked ? (
        <div
          aria-label={item.title}
          className={`${baseClasses} gap-3 p-3 text-left sm:gap-4 border-border-light bg-neutral-50 ${
            item.blockedBy ? "" : "opacity-60"
          } cursor-default`}
        >
          {content}
        </div>
      ) : (
        <div
          className={`${baseClasses} bg-white ${
            isCurrent
              ? "border-primary-400 shadow-ds-raised ring-2 ring-primary-100 hover:border-primary-500"
              : "border-border-light hover:border-primary-300 hover:shadow-ds-raised"
          }`}
        >
          <RowButton onClick={handleClick} aria-label={item.title}>
            {content}
          </RowButton>
        </div>
      )}
    </motion.div>
  );
};
