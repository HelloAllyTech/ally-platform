import { FC } from "react";

import { useTranslation } from "react-i18next";

import { formatTrackBlocker } from "@components/track-visuals/trackBlocker";
import { TrackBlocker } from "@types";

interface LockedItemNoticeProps {
  /** What still needs finishing: the server's own, or the earliest unfinished item before this one. */
  blocker: TrackBlocker | null;
  onGoToBlocker: (itemId: string) => void;
}

/**
 * Shown in place of the item when the learner reaches one the course has not
 * opened yet (a link, a resume, or an item's own Continue that ran ahead of
 * its completion). It says what to finish first and takes them there, instead
 * of a load error with a Retry that can never succeed.
 */
export const LockedItemNotice: FC<LockedItemNoticeProps> = ({ blocker, onGoToBlocker }) => {
  const { t, i18n } = useTranslation();
  const lines = blocker ? formatTrackBlocker(blocker, t, i18n.language) : [];
  const showButton = !!blocker && blocker.action !== "NONE";

  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
      data-testid="locked-item-notice"
    >
      <p className="font-medium text-typography-900">{t("tracks2.player.lockedTitle")}</p>
      {lines.length > 0 ? (
        lines.map(line => (
          <p key={line} className="text-typography-700">
            {line}
          </p>
        ))
      ) : (
        <p className="text-typography-700">{t("tracks2.player.lockedFallback")}</p>
      )}
      {showButton && blocker && (
        <button
          type="button"
          onClick={() => onGoToBlocker(blocker.itemId)}
          className="mt-1 rounded-full bg-primary-500 px-6 py-2 text-sm font-medium text-white hover:bg-primary-600 max-md:min-h-11"
        >
          {blocker.action === "RETRY"
            ? t("tracks2.blocker.tryAgain")
            : t("tracks2.player.lockedGoTo", { title: blocker.title })}
        </button>
      )}
    </div>
  );
};
