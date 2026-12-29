import { FC } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { useGetLearnTrackProgressQuery, useLazyGetNextTrackItemQuery } from "@api";
import { ArrowRight } from "@assets";
import { ROUTES, buildTrackItemRoute, buildTrackRoute } from "@constants";

import { TrackProgressBody } from "./components/TrackProgressBody";

/**
 * A learner's progress-and-feedback dashboard for one course: percent
 * complete plus consolidated skill feedback across every roleplay session
 * evaluated so far. Complements Track Overview ("what's next") rather than
 * replacing it — this page answers "what have I shown so far".
 */
export const TrackProgress: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { trackId = "" } = useParams<{ trackId: string }>();

  const {
    data: dashboard,
    isLoading,
    isError,
  } = useGetLearnTrackProgressQuery({ trackId }, { skip: !trackId });
  const [getNextItem] = useLazyGetNextTrackItemQuery();

  // Reaching this page at all means the learner is enrolled (the endpoint
  // 403s otherwise), so — unlike Track Overview's Start/Continue — there is
  // no enroll branch here.
  const handleContinuePress = async () => {
    try {
      const nextResult = await getNextItem({ trackId }).unwrap();
      if (nextResult.trackCompleted || !nextResult.nextItem) return;
      navigate(buildTrackItemRoute(trackId, nextResult.nextItem.id));
    } catch {
      // Swallow — the learner stays on the dashboard and can retry.
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-full items-center justify-center bg-ds-paper">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-500" />
      </div>
    );
  }

  // A reply that is not a dashboard (an empty one, an older server) reads as no dashboard, not a crash.
  if (isError || !dashboard || !Array.isArray(dashboard.sections)) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center bg-ds-paper px-6 text-center">
        <div className="mb-4 text-lg text-typography-700">
          {t("tracks2.progressDashboard.notFound")}
        </div>
        <Button onClick={() => navigate(`${ROUTES.LEARN}?tab=courses`)}>
          {t("common.backToLearn")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-full w-full max-w-3xl bg-ds-paper px-4 pb-16 font-primary sm:px-6">
      <div className="pt-4 pb-3 flex items-center gap-2 text-sm text-typography-700 min-w-0">
        <Button variant="link" size="sm" onClick={() => navigate(buildTrackRoute(trackId))}>
          {dashboard.title}
        </Button>
        <ArrowRight />
        <span className="text-primary-500 font-medium truncate">
          {t("tracks2.progressDashboard.title")}
        </span>
      </div>

      <TrackProgressBody dashboard={dashboard} onContinuePress={handleContinuePress} />
    </div>
  );
};

export default TrackProgress;
