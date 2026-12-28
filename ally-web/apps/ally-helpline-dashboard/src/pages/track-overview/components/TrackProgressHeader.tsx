import { FC } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { Button, RowButton } from "@ally-ui-mono/design-system";
import { CustomImage, RichTextRenderer } from "@ally-ui-mono/ui-shared";
import { ArrowRight } from "@assets";
import { CourseDueLine } from "@components/course-due-line";
import { ROUTES } from "@constants";
import { TrackDetail } from "@types";

import { CourseReminderLine } from "./CourseReminderLine";

interface TrackProgressHeaderProps {
  track: TrackDetail;
  isStarting: boolean;
  onStartOrContinue: () => void;
  /**
   * Opens the progress + consolidated feedback drawer. Omitted (e.g. before
   * enrollment) means the bar renders inert — there is no progress to drill
   * into yet.
   */
  onProgressClick?: () => void;
}

/**
 * Header of the track overview: cover, title, progress bar,
 * "n of m" and the Start/Continue CTA.
 */
export const TrackProgressHeader: FC<TrackProgressHeaderProps> = ({
  track,
  isStarting,
  onStartOrContinue,
  onProgressClick,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const total = track.totalItems || 0;
  const completed = track.completedItems || 0;
  const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isComplete = Boolean(track.completedAt) || (total > 0 && completed >= total);
  const hasProgress = completed > 0;

  const ctaLabel = !track.enrolled
    ? t("common.start")
    : hasProgress
      ? t("common.continue")
      : t("common.start");

  const progressContent = (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex w-full items-center gap-3">
        <div
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-200"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`${progressPct}%`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${isComplete ? "bg-success-300" : "bg-primary-500"}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="whitespace-nowrap text-sm font-medium text-typography-700">
          {t("tracks2.progress", { completed, total })}
        </span>
        {onProgressClick && (
          <span className="flex-shrink-0 text-typography-500">
            <ArrowRight />
          </span>
        )}
      </div>
      {onProgressClick && (
        <span className="text-xs font-medium text-primary-500">
          {t("tracks2.progressDashboard.tapHint")}
        </span>
      )}
    </div>
  );

  return (
    <div className="bg-white pb-3 pt-2">
      <div className="pt-4 pb-3 flex items-center gap-2 text-sm text-typography-700 min-w-0">
        <Button variant="link" size="sm" onClick={() => navigate(`${ROUTES.LEARN}?tab=courses`)}>
          {t("tracks2.breadcrumb")}
        </Button>
        <ArrowRight />
        <span className="text-primary-500 font-medium truncate">{track.title}</span>
      </div>

      {track.coverImageUrl && (
        <div className="relative h-[140px] sm:h-[220px] w-full rounded-ds-card overflow-hidden">
          <CustomImage
            src={track.coverImageUrl}
            alt={track.title}
            className="w-full h-full object-cover bg-background-secondary"
          />
        </div>
      )}

      <div className="pt-4 sm:pt-6">
        <h1 className="mb-2 text-xl sm:text-2xl font-bold text-typography-900">{track.title}</h1>
        <CourseDueLine dueAt={track.dueAt} isComplete={isComplete} className="mb-3" />

        {onProgressClick ? (
          <div className="mb-4 rounded-ds-card border border-ds-line">
            <RowButton onClick={onProgressClick} aria-label={t("tracks2.viewProgress")}>
              {progressContent}
            </RowButton>
          </div>
        ) : (
          <div className="mb-4 p-3">{progressContent}</div>
        )}

        {track.description && (
          <RichTextRenderer
            content={track.description}
            className="text-sm sm:text-base mb-4 break-words"
          />
        )}

        {!isComplete && (
          <div className="w-full sm:w-auto [&>button]:w-full sm:[&>button]:w-auto">
            <Button onClick={onStartOrContinue} disabled={isStarting}>
              {isStarting ? t("common.starting") : ctaLabel}
            </Button>
          </div>
        )}
        {isComplete && (
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-success-50 text-success-800 rounded-full text-sm font-medium">
            {t("tracks2.trackCompleted")}
          </div>
        )}
        {track.enrolled && !isComplete && track.id && <CourseReminderLine trackId={track.id} />}
      </div>
    </div>
  );
};
