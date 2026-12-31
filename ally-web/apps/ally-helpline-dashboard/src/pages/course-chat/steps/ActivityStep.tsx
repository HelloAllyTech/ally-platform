import { FC, useState } from "react";

import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";
import { StartTrackItemResponse, TrackItemStatus, TrackItemType } from "@types";

import { StepProps } from "./stepTypes";
import { useStartItem } from "./useStartItem";
import { AnnotationItemPlayer } from "../../track-player/components/players/annotation/AnnotationItemPlayer";
import { BranchingScenarioPlayer } from "../../track-player/components/players/BranchingScenarioPlayer";
import { BucketSortPlayer } from "../../track-player/components/players/BucketSortPlayer";
import { GameItemPlayer } from "../../track-player/components/players/GameItemPlayer";
import { RoleplayItemPlayer } from "../../track-player/components/players/RoleplayItemPlayer";
import { VideoItemPlayer } from "../../track-player/components/players/VideoItemPlayer";
import { AllyBubble, AllyReaction, NextMove, StepLoading } from "../Bubbles";
import { variantFor } from "../voice";

/** The line Ally says before each kind of activity, and the word on its button. */
const KIND_KEYS: Partial<Record<TrackItemType, string>> = {
  [TrackItemType.VIDEO]: "video",
  [TrackItemType.ROLEPLAY]: "roleplay",
  [TrackItemType.CASE]: "case",
  [TrackItemType.GAME]: "game",
  [TrackItemType.BUCKET_SORT]: "bucketSort",
  [TrackItemType.BRANCHING_SCENARIO]: "branching",
  [TrackItemType.ANNOTATED_ARTIFACT]: "annotation",
};

/**
 * A video, a practice call or any other hands-on activity. The chat introduces it and opens the
 * course's own player over the conversation, so the activity is played, marked and completed
 * exactly as in the step-by-step course. Nothing is opened until the learner asks: opening some
 * activities counts as doing them.
 */
export const ActivityStep: FC<StepProps> = ({
  trackId,
  item,
  languageCode,
  onNext,
  hasNext,
  askedAt,
}) => {
  const { t } = useTranslation();
  const { payload, failed, isStarting, start } = useStartItem(item.id, false);
  const [open, setOpen] = useState(false);
  const [completedHere, setCompletedHere] = useState(false);
  const done = item.status === TrackItemStatus.COMPLETED || completedHere;
  const kind = KIND_KEYS[item.type] ?? "activity";

  const openActivity = async () => {
    const fresh = payload ?? (await start());
    if (fresh) setOpen(true);
  };

  const close = () => setOpen(false);
  const onCompleted = () => setCompletedHere(true);
  const closeAndNext = () => {
    close();
    onNext();
  };

  const player = (started: StartTrackItemResponse) => {
    switch (started.type) {
      case TrackItemType.VIDEO:
        return (
          <VideoItemPlayer
            payload={started}
            itemId={item.id}
            trackId={trackId}
            alreadyCompleted={done}
            languageCode={languageCode}
            onCompleted={onCompleted}
          />
        );
      case TrackItemType.ANNOTATED_ARTIFACT:
        return (
          <AnnotationItemPlayer
            payload={started}
            itemId={item.id}
            alreadyCompleted={done}
            onCompleted={onCompleted}
          />
        );
      case TrackItemType.GAME:
        return <GameItemPlayer payload={started} itemId={item.id} onCompleted={onCompleted} />;
      case TrackItemType.BRANCHING_SCENARIO:
        return (
          <BranchingScenarioPlayer
            payload={started}
            itemId={item.id}
            onCompleted={onCompleted}
            onRequestNext={closeAndNext}
            onBackToCourse={close}
          />
        );
      case TrackItemType.BUCKET_SORT:
        return (
          <BucketSortPlayer
            payload={started}
            itemId={item.id}
            onCompleted={onCompleted}
            onRequestNext={closeAndNext}
          />
        );
      case TrackItemType.ROLEPLAY:
      case TrackItemType.CASE:
        return (
          <RoleplayItemPlayer
            payload={started}
            item={item}
            trackId={trackId}
            alreadyCompleted={done}
            // The call's summary comes back to this conversation, not the step-by-step course.
            trackContextExtras={{ returnTo: "chat" }}
            onMovedOn={closeAndNext}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <AllyBubble testId="activity-card">
        <p>{t(`courseChat.activity.${kind}.intro`)}</p>
        {done && (
          <p className="mt-2 text-sm font-medium text-success-800">
            {t("courseChat.activity.done")}
          </p>
        )}
        {failed && <p className="mt-2 text-sm text-error-700">{t("courseChat.loadFailed")}</p>}
        <div className="mt-3">
          <Button
            variant={done ? "secondary" : "primary"}
            onClick={() => void openActivity()}
            disabled={isStarting}
          >
            {done ? t("courseChat.activity.openAgain") : t(`courseChat.activity.${kind}.open`)}
          </Button>
        </div>
      </AllyBubble>

      {/* Finished just now, in this visit: Ally says so. */}
      {completedHere && !open && (
        <AllyReaction testId="reaction">
          {t(`courseChat.react.activityDone${variantFor(item.id, 3)}`)}
        </AllyReaction>
      )}

      {askedAt(0, true)}

      {done && hasNext && (
        <NextMove label={t("courseChat.carryOn")} onClick={onNext} testId="carry-on" />
      )}

      {/* On the page itself, not inside the conversation's scroll area, so it covers the whole screen. */}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex flex-col bg-white"
            role="dialog"
            aria-modal="true"
            aria-label={item.title}
            data-testid="activity-overlay"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-light px-4 py-3">
              <p className="min-w-0 truncate font-semibold text-typography-900">{item.title}</p>
              <Button variant="secondary" size="sm" onClick={close}>
                {t("courseChat.activity.backToChat")}
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {payload ? player(payload) : <StepLoading />}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
