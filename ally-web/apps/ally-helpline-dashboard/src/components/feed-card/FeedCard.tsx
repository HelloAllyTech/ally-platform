import { FC, useCallback, useMemo, useState, useRef, useEffect } from "react";

import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { Button, Tag } from "@ally-ui-mono/design-system";
import { htmlToPlainText } from "@ally-ui-mono/shared";
import { CustomImage } from "@ally-ui-mono/ui-shared";
import { useLazyGetGeneralCommentsOverviewQuery } from "@api";
import { ReviewTranscript, ScribeImage } from "@assets";
import { AudioTranscriptPlayer, ReactionsModal } from "@components";
import {
  ANALYTICS_EVENTS,
  ANALYTICS_PROPS,
  REVIEW_RECORDING_SOURCE,
} from "@constants/analyticsEvents";
import { useAnalytics, useUser } from "@hooks";
import { getFormattedTimeFromDuration, formatDateTime, formatRelativeTime } from "@utils";

import CommentsSection from "./CommentsSection";
import EmojiStack from "./EmojiStack";
import { FeedCardProps } from "./types";

const FeedCard: FC<FeedCardProps> = ({
  id,
  createdAt,
  user,
  scenario,
  reactions,
  commentsCount,
  note,
  onReviewTranscript,
  duration,
  dateTime,
  badgeBgColor,
  badgeTextColor,
  badgeText,
  isEdited = false,
  isReviewed = false,
  isViewMoreExpanded = false,
  isScribeReview,
  onTapViewMore,
  scribeSummaryName,
  audioUrl,
}) => {
  const { user: currentDetails } = useUser();
  const { t, i18n } = useTranslation();
  const { track } = useAnalytics();

  // Memoised: AudioTranscriptPlayer re-runs its play-state effect whenever this
  // identity changes, so an inline arrow would report on every render.
  const handleRecordingPlayStateChange = useCallback(
    (isPlaying: boolean) => {
      // Only the false -> true edge is a press of play; pausing and the end of
      // the clip both report `false`.
      if (!isPlaying) return;
      track(ANALYTICS_EVENTS.REVIEW_RECORDING_PLAYED, {
        [ANALYTICS_PROPS.REVIEW_ID]: id,
        [ANALYTICS_PROPS.SOURCE]: REVIEW_RECORDING_SOURCE.REVIEW_LIST,
      });
    },
    [track, id],
  );

  const [isReactionsModalOpen, setIsReactionsModalOpen] = useState(false);
  const [isCommentsExpanded, setIsCommentsExpanded] = useState(false);
  const titleMeasureRef = useRef<HTMLDivElement>(null);
  const descriptionMeasureRef = useRef<HTMLDivElement>(null);
  const [isTitleTwoLines, setIsTitleTwoLines] = useState(false);
  const [shouldShowViewMoreButton, setShouldShowViewMoreButton] = useState(false);

  const descriptionMaxLines = isTitleTwoLines ? 1 : 2;
  const descriptionLineClampClass = isViewMoreExpanded
    ? ""
    : isTitleTwoLines
      ? "line-clamp-1"
      : "line-clamp-2";

  const descriptionPlainText = useMemo(
    () => htmlToPlainText(scenario?.description),
    [scenario?.description],
  );

  useEffect(() => {
    const el = titleMeasureRef.current;
    if (!el || scenario?.title == null) {
      setIsTitleTwoLines(false);
      return;
    }
    setIsTitleTwoLines(el.scrollHeight > el.clientHeight);
  }, [scenario?.title]);

  useEffect(() => {
    const el = descriptionMeasureRef.current;
    if (!el || scenario?.description == null) {
      setShouldShowViewMoreButton(false);
      return;
    }
    setShouldShowViewMoreButton(el.scrollHeight > el.clientHeight);
  }, [scenario?.description, descriptionMaxLines]);

  const formattedDateTime = formatDateTime(dateTime, i18n.language);
  const relativeTime = formatRelativeTime(createdAt, t);

  const entries = Object.entries(reactions ?? {});
  const unicodeCodes = entries.map(([code]) => code);
  const totalReactionCount = entries.reduce((sum, [, count]) => sum + count, 0);

  const [
    fetchGeneralCommentsOverview,
    { data: generalCommentsData, isLoading: isGeneralCommentsLoading },
  ] = useLazyGetGeneralCommentsOverviewQuery();

  const comments = useMemo(() => {
    return generalCommentsData?.data ?? [];
  }, [generalCommentsData]);

  const handleCommentsClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const willExpand = !isCommentsExpanded;
    if (willExpand && id) {
      fetchGeneralCommentsOverview({
        reviewId: id,
        limit: 2,
        offset: 0,
        isScribe: isScribeReview ?? false,
      });
    }
    setIsCommentsExpanded(willExpand);
  };

  const handleReactionsClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setIsReactionsModalOpen(true);
  };

  const handleCloseReactionsModal = () => {
    setIsReactionsModalOpen(false);
  };

  const collapseComments = () => {
    setIsCommentsExpanded(false);
  };

  const fallbackText = () => {
    if (user?.name?.length > 1) {
      return user?.name?.slice(0, 1)?.toUpperCase();
    }
    if (user?.name?.length === 1) {
      return user?.name?.toUpperCase();
    }
    return "--";
  };

  const divider = () => {
    return <div className="w-full h-[0.5px] bg-ds-line" />;
  };

  const userImage = useMemo(() => {
    if (user?.id === currentDetails?.id) {
      return currentDetails?.profileImageUrl;
    }
    return user?.profileImage;
  }, [user, currentDetails]);

  const headerSection = () => {
    return (
      <div className="flex items-center justify-between cursor-default">
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full overflow-hidden ${!user?.profileImage ? "border border-border-light" : ""} flex items-center justify-center flex-shrink-0`}
          >
            <CustomImage
              src={userImage}
              alt={user?.name ?? ""}
              fallbackText={fallbackText()}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex flex-col">
            <span className="font-primary font-medium text-sm sm:text-base leading-[1.4] text-ds-ink">
              {user?.name ?? ""}
            </span>
            <div className="flex items-center gap-1">
              <span className="font-primary ds-type-caption text-ds-muted">{relativeTime}</span>
              {isEdited && (
                <>
                  <span className="font-primary ds-type-caption text-ds-muted">•</span>
                  <span className="font-primary ds-type-caption text-ds-muted">
                    {t("review.feedCard.edited")}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        {isReviewed && reviewedBadge()}
      </div>
    );
  };

  const reviewedBadge = () => {
    return (
      <div className="flex-shrink-0">
        <Tag tone="success">
          <svg
            className="mr-1"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden
          >
            <path
              d="M20 6L9 17l-5-5"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {t("review.feedCard.reviewed", "Reviewed")}
        </Tag>
      </div>
    );
  };

  const badgeSection = () => {
    return (
      <div
        className="h-4 w-fit flex flex-col rounded-ds-sm items-center justify-center px-1 py-[1.5px] ds-type-caption"
        style={{
          backgroundColor: badgeBgColor ?? "var(--ds-sunken)",
          color: badgeTextColor ?? "var(--ds-ink-2)",
        }}
      >
        {badgeText}
      </div>
    );
  };

  const scenarioSection = () => {
    return (
      <div className="flex flex-col gap-2 cursor-default">
        <div className="font-primary text-sm sm:text-base leading-5 text-ds-ink line-clamp-3">
          {note}
        </div>
        {!isScribeReview && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
            <span className="font-primary ds-type-caption text-ds-muted">
              {t("review.feedCard.dateTime")}: {formattedDateTime}
            </span>
            <span className="font-tertiary text-lg text-border-medium hidden sm:block">•</span>
            <span className="font-primary ds-type-caption text-ds-muted">
              {duration < 60
                ? `${t("review.feedCard.duration")}: ${getFormattedTimeFromDuration(duration, "ss")} ${t("review.feedCard.sec")}`
                : `${t("review.feedCard.duration")}: ${getFormattedTimeFromDuration(duration, "mm:ss")} ${t("review.feedCard.min")}`}
            </span>
          </div>
        )}

        <div
          className="border-[0.5px] rounded-ds-card overflow-hidden cursor-pointer"
          onClick={onReviewTranscript}
          data-testid="scenario-section-container"
        >
          <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 p-3 sm:p-4">
            <div
              className={`flex-shrink-0 w-full sm:w-[200px] rounded-ds-sm overflow-hidden ${isScribeReview ? "h-[95px] sm:h-[85px]" : "h-[120px] sm:h-[110px]"}`}
            >
              {isScribeReview ? (
                <div className="w-full h-full flex items-center justify-center bg-neutral-50 rounded-ds-control">
                  <ScribeImage className="w-full h-full object-cover" />
                </div>
              ) : (
                <CustomImage
                  src={scenario?.coverImageUrl}
                  alt={scenario?.title}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div
              className={`flex flex-col justify-center flex-1 min-w-0 relative overflow-hidden ${isScribeReview ? "sm:min-h-[85px]" : "sm:min-h-[110px]"}`}
            >
              {badgeText && badgeText.length > 0 && badgeSection()}
              {/* Hidden: measure if title wraps to 2 lines (overflow 1 line) */}
              <div
                ref={titleMeasureRef}
                aria-hidden
                className="font-primary text-sm sm:text-lg sm:leading-[1.3] text-ds-ink line-clamp-1 absolute left-0 right-0 top-0 opacity-0 pointer-events-none select-none"
              >
                {scenario?.title}
              </div>
              <div className="overflow-hidden font-primary text-sm sm:text-lg sm:leading-[1.3] text-ds-ink py-1 sm:py-2 line-clamp-2">
                {isScribeReview ? scribeSummaryName : scenario?.title}
              </div>
              {/* Hidden: measure if description overflows 1 or 2 lines */}
              <div
                ref={descriptionMeasureRef}
                aria-hidden
                className={`font-primary text-xs sm:text-sm text-black/60 sm:leading-[1.3] absolute left-0 right-0 top-0 opacity-0 pointer-events-none select-none ${descriptionMaxLines === 1 ? "line-clamp-1" : "line-clamp-2"}`}
              >
                {descriptionPlainText}
              </div>
              <div
                className={`font-primary text-xs sm:text-sm text-black/60 sm:leading-[1.3] ${descriptionLineClampClass} ${isScribeReview ? "whitespace-pre-wrap" : ""}`}
              >
                {isScribeReview
                  ? `Date & time: ${formattedDateTime}   Duration: ${
                      duration < 60
                        ? `${getFormattedTimeFromDuration(duration, "ss")} ${t("review.feedCard.sec")}`
                        : `${getFormattedTimeFromDuration(duration, "mm:ss")} ${t("review.feedCard.min")}`
                    }`
                  : descriptionPlainText}
              </div>

              {shouldShowViewMoreButton && renderShowMoreLess()}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderShowMoreLess = () => {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="font-primary text-xs sm:text-sm sm:leading-[1.3] mt-1 font-medium text-primary-500"
        >
          <Button
            variant="link"
            size="sm"
            data-testid="resource-card-toggle-button"
            onClick={e => {
              e.stopPropagation();
              onTapViewMore();
            }}
          >
            {isViewMoreExpanded ? (
              <span className="flex items-center" data-testid="resource-card-view-less">
                {t("common.viewLess")}
              </span>
            ) : (
              <span className="flex items-center" data-testid="resource-card-view-more">
                {t("common.viewMore")}
              </span>
            )}
          </Button>
        </motion.div>
      </AnimatePresence>
    );
  };

  const reviewTranscriptSection = () => {
    return (
      <div className="flex justify-center">
        <Button
          variant="link"
          onClick={onReviewTranscript}
          icon={<ReviewTranscript className="w-5 h-5 sm:w-6 sm:h-6" />}
        >
          {t("review.feedCard.reviewTranscript")}
        </Button>
      </div>
    );
  };

  const reactionsAndCommentsCountSection = () => {
    return (
      <div className="flex items-center justify-between gap-2">
        {totalReactionCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReactionsClick}
            icon={<EmojiStack unicodeCodes={unicodeCodes} />}
          >
            {totalReactionCount}{" "}
            {totalReactionCount !== 1
              ? t("review.feedCard.reactions_plural")
              : t("review.feedCard.reactions")}
          </Button>
        )}
        {commentsCount > 0 && (
          <div className="ml-auto flex-shrink-0">
            <Button variant="ghost" size="sm" onClick={handleCommentsClick}>
              {commentsCount}{" "}
              {commentsCount !== 1
                ? t("review.feedCard.comments_plural")
                : t("review.feedCard.comments")}
            </Button>
          </div>
        )}
      </div>
    );
  };

  const renderCommentsSection = () => {
    if (isGeneralCommentsLoading)
      return (
        <div className="flex items-center justify-center py-4">
          <div className="w-5 h-5 border-2 border-gray-300 border-t-primary-500 rounded-full animate-spin" />
        </div>
      );
    if (comments.length > 0)
      return (
        <CommentsSection
          comments={comments}
          collapseComments={collapseComments}
          handleShowMore={generalCommentsData?.count > 2 ? () => onReviewTranscript() : null}
        />
      );
    return (
      <div className="flex items-center justify-center py-4">
        <span className="font-primary text-xs sm:text-sm leading-[1.5] text-typography-800">
          {t("review.feedCard.noComments")}
        </span>
      </div>
    );
  };

  return (
    <>
      <div className="w-full bg-white font-primary rounded-ds-card border-[0.5px] border-border flex flex-col gap-3 sm:gap-4 p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:gap-4 w-full">
          {headerSection()}

          {divider()}

          {scenarioSection()}

          {!isScribeReview && audioUrl && (
            <div
              className="rounded-ds-card border-[0.5px] px-3 py-2"
              onClick={e => e.stopPropagation()}
            >
              <AudioTranscriptPlayer
                audioUrl={audioUrl}
                onPlayStateChange={handleRecordingPlayStateChange}
              />
            </div>
          )}

          {reviewTranscriptSection()}

          {(totalReactionCount > 0 || commentsCount > 0) && (
            <>
              {divider()}
              {reactionsAndCommentsCountSection()}
            </>
          )}

          {isCommentsExpanded && renderCommentsSection()}
        </div>
      </div>

      <ReactionsModal
        isOpen={isReactionsModalOpen}
        onClose={handleCloseReactionsModal}
        reviewId={id}
        isScribeReview={isScribeReview}
      />
    </>
  );
};

export default FeedCard;
