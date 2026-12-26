import { FC, useEffect, useRef, useState } from "react";

import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  Button,
  Field,
  NumberField,
  Tabs,
  Input,
  Textarea,
  Tooltip,
  TooltipProvider,
  Spinner,
} from "@ally-ui-mono/design-system";
import {
  useGetMinimumAndroidVersionQuery,
  useGetMinimumIosVersionQuery,
  useLazyGetAndroidWhatsNewSuggestionQuery,
  useLazyGetIosWhatsNewSuggestionQuery,
  useSubmitIosAppStoreReviewMutation,
  useTriggerAndroidPromotionMutation,
  useTriggerMobileReleaseMutation,
  useUpdateMinimumAppVersionMutation,
} from "@api";
import { ActionConfirmationPopup } from "@components";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { AndroidReleasePipeline } from "./components/AndroidReleasePipeline";
import { IosReleasePipeline } from "./components/IosReleasePipeline";
import { NextCheckPanel } from "./components/NextCheckPanel";
import { PlatformStatusCard } from "./components/PlatformStatusCard";
import { RecommendedActionBanner } from "./components/RecommendedActionBanner";
import {
  deriveRecommendedAction,
  findLastRun,
  findLastSuccessfulRun,
  getAppStoreReviewSubmissionStatusDisplay,
  getTestflightStatusDisplay,
  isReleaseInProgress,
  isRunAfter,
  isValidVersionFormat,
  isVersionGreaterThan,
} from "./mobileReleaseStatus";
import { AndroidReleasesTab } from "./tabs/AndroidReleasesTab";
import { AppStoreSubmissionsTab } from "./tabs/AppStoreSubmissionsTab";
import { IosTestflightTab } from "./tabs/IosTestflightTab";
import { ReleaseHistoryTab } from "./tabs/ReleaseHistoryTab";
import { useMobileReleases } from "./useMobileReleases";

/** Rollout percentage the Android promotion dialog opens on — a conservative staged start. */
const DEFAULT_ANDROID_ROLLOUT_PERCENTAGE = 20;
const MIN_ROLLOUT_PERCENTAGE = 1;
const MAX_ROLLOUT_PERCENTAGE = 100;

/** Matches the backend DTOs' @MaxLength(4000) on both platforms' What's New fields. */
const WHATS_NEW_MAX_LENGTH = 4000;

/** Default helper text under the "What's New" field, regardless of suggestion state. */
const WHATS_NEW_HELPER_TEXT =
  "Shown to users in the App Store update notes. Leave blank to keep whatever's already set in App Store Connect.";
const WHATS_NEW_NO_NEW_COMMITS_NOTE =
  "No new commits since the last release to summarize — write your own, or leave blank.";
const WHATS_NEW_SUGGESTION_FAILED_NOTE =
  "Couldn't generate a suggestion — write your own, or leave blank.";

const HISTORY_TABS = [
  { id: "android", label: "Android Releases" },
  { id: "ios", label: "iOS / TestFlight" },
  { id: "app-store", label: "App Store Submissions" },
  { id: "history", label: "Release History" },
] as const;

export const MobileReleases: FC = () => {
  const {
    runs,
    isRunsLoading,
    isRunsFetching,
    isRunsError,
    versions,
    isVersionsLoading,
    isVersionsError,
    testflightStatus,
    isTestflightStatusLoading,
    isTestflightStatusError,
    testflightHistory,
    isTestflightHistoryLoading,
    isTestflightHistoryError,
    appStoreReviewHistory,
    isAppStoreReviewHistoryLoading,
    isAppStoreReviewHistoryError,
    androidProductionStatus,
    isAndroidProductionStatusLoading,
    isAndroidProductionStatusError,
  } = useMobileReleases();

  const testflightStatusDisplay = testflightStatus
    ? getTestflightStatusDisplay(testflightStatus)
    : null;

  // While this hasn't finished loading (or failed to), appStoreReviewHistory defaults to []
  // — indistinguishable from "genuinely never submitted" — so matchingSubmission must not be
  // trusted as a real answer yet; treat it as unknown rather than "not submitted".
  const isAppStoreSubmissionStatusUnknown =
    isAppStoreReviewHistoryLoading || isAppStoreReviewHistoryError;
  const matchingSubmission = testflightStatus?.buildVersion
    ? appStoreReviewHistory.find(entry => entry.versionString === testflightStatus.buildVersion)
    : undefined;
  // Validation signal for the App Store review dialog: warn, don't block — re-submitting after
  // Apple rejected it (DEVELOPER_REJECTED, METADATA_REJECTED equivalents surface as no matching
  // submission once a new one starts, but a same-day resubmission attempt is still worth flagging)
  // is a real, legitimate thing to do, just one the operator should do knowingly.
  const iosAlreadySubmittedWarning = matchingSubmission
    ? `Build ${testflightStatus?.buildVersion} was already submitted on ${formatDateTime(matchingSubmission.submittedDate)} — status: ${getAppStoreReviewSubmissionStatusDisplay(matchingSubmission.state).label}. Submitting again may error or create a duplicate submission.`
    : isAppStoreSubmissionStatusUnknown && testflightStatus?.buildVersion
      ? `Couldn't confirm whether build ${testflightStatus.buildVersion} was already submitted for review — App Store review history hasn't finished loading. Check App Store Connect before submitting, to avoid a duplicate.`
      : null;
  const recommendedAction = deriveRecommendedAction(
    testflightStatus,
    appStoreReviewHistory,
    isAppStoreReviewHistoryLoading,
    isAppStoreReviewHistoryError,
  );
  const currentBuildUploadedDate =
    testflightHistory.find(entry => entry.buildId === testflightStatus?.buildId)?.uploadedDate ??
    null;

  const lastAndroidPromoteRun = findLastRun(runs, "Promote Android");
  const lastAndroidBuildRun = findLastSuccessfulRun(runs, "Android Build");
  // A promotion only counts as "already done" for the current build if it happened after that
  // build's own upload — otherwise it's a promotion of some earlier version.
  const isAndroidAlreadyPromoted =
    isRunAfter(lastAndroidPromoteRun, lastAndroidBuildRun) &&
    lastAndroidPromoteRun?.conclusion === "success";
  const androidLastReleaseDate = lastAndroidBuildRun?.updatedAt ?? null;
  const iosLastReleaseDate = testflightHistory[0]?.uploadedDate ?? null;
  const releaseInProgress = isReleaseInProgress(runs);

  // The open history tab lives in `?tab=<id>` so a link opens it. The first is
  // the default and so the absent value; an unknown id falls back to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tabIndex = Math.max(
    0,
    HISTORY_TABS.findIndex(t => t.id === requestedTab),
  );
  const setTabIndex = (index: number) =>
    setSearchParams(
      current => {
        const next = new URLSearchParams(current);
        if (index === 0) next.delete("tab");
        else next.set("tab", HISTORY_TABS[index].id);
        return next;
      },
      { replace: true },
    );

  const [isConfirmingTrigger, setIsConfirmingTrigger] = useState(false);
  const [triggerRelease, { isLoading: isTriggering }] = useTriggerMobileReleaseMutation();

  const handleTrigger = async () => {
    try {
      await triggerRelease().unwrap();
      toast.success("Release dispatched — new run should appear in Release History shortly.");
      setIsConfirmingTrigger(false);
    } catch (error) {
      // Leave the dialog open on failure so the operator can see the error message and retry.
      const message =
        (error as { data?: { message?: string } })?.data?.message ??
        "Failed to dispatch the release. Please try again.";
      toast.error(message);
    }
  };

  const [isConfirmingAndroidPromotion, setIsConfirmingAndroidPromotion] = useState(false);
  const [androidRolloutPercentage, setAndroidRolloutPercentage] = useState(
    DEFAULT_ANDROID_ROLLOUT_PERCENTAGE,
  );
  const [androidWhatsNewText, setAndroidWhatsNewText] = useState("");
  const [androidWhatsNewSuggestionNote, setAndroidWhatsNewSuggestionNote] = useState<string | null>(
    null,
  );
  const [triggerAndroidPromotion, { isLoading: isPromotingAndroid }] =
    useTriggerAndroidPromotionMutation();
  const [fetchAndroidWhatsNewSuggestion, { isFetching: isFetchingAndroidWhatsNewSuggestion }] =
    useLazyGetAndroidWhatsNewSuggestionQuery();
  // Same stale-response guard as whatsNewSuggestionRequestIdRef below, for the Android dialog.
  const androidWhatsNewSuggestionRequestIdRef = useRef(0);
  const isAndroidRolloutPercentageValid =
    Number.isInteger(androidRolloutPercentage) &&
    androidRolloutPercentage >= MIN_ROLLOUT_PERCENTAGE &&
    androidRolloutPercentage <= MAX_ROLLOUT_PERCENTAGE;

  const handleOpenAndroidPromotionDialog = () => {
    const requestId = ++androidWhatsNewSuggestionRequestIdRef.current;
    setAndroidRolloutPercentage(DEFAULT_ANDROID_ROLLOUT_PERCENTAGE);
    setAndroidWhatsNewText("");
    setAndroidWhatsNewSuggestionNote(null);
    setIsConfirmingAndroidPromotion(true);

    // Fires only now, on open — not automatically/on a poll — since this
    // calls an LLM server-side and costs real tokens.
    fetchAndroidWhatsNewSuggestion()
      .unwrap()
      .then(response => {
        if (androidWhatsNewSuggestionRequestIdRef.current !== requestId) return;
        if (response.suggestion) {
          setAndroidWhatsNewText(response.suggestion);
        } else {
          setAndroidWhatsNewSuggestionNote(WHATS_NEW_NO_NEW_COMMITS_NOTE);
        }
      })
      .catch(() => {
        if (androidWhatsNewSuggestionRequestIdRef.current !== requestId) return;
        setAndroidWhatsNewSuggestionNote(WHATS_NEW_SUGGESTION_FAILED_NOTE);
      });
  };

  const handlePromoteAndroid = async () => {
    if (!isAndroidRolloutPercentageValid) return;
    try {
      await triggerAndroidPromotion({
        rolloutPercentage: androidRolloutPercentage,
        whatsNew: androidWhatsNewText.trim() || undefined,
      }).unwrap();
      toast.success(
        "Android promotion dispatched — new run should appear in Release History shortly.",
      );
      setIsConfirmingAndroidPromotion(false);
    } catch (error) {
      // Same pattern as handleTrigger above: leave the dialog open on failure
      // so the operator can see the error message and retry.
      const message =
        (error as { data?: { message?: string } })?.data?.message ??
        "Failed to promote the Android build. Please try again.";
      toast.error(message);
    }
  };

  const [isConfirmingAppStoreReview, setIsConfirmingAppStoreReview] = useState(false);
  const [whatsNewText, setWhatsNewText] = useState("");
  const [whatsNewSuggestionNote, setWhatsNewSuggestionNote] = useState<string | null>(null);
  const [submitAppStoreReview, { isLoading: isSubmittingAppStoreReview }] =
    useSubmitIosAppStoreReviewMutation();
  const [fetchIosWhatsNewSuggestion, { isFetching: isFetchingWhatsNewSuggestion }] =
    useLazyGetIosWhatsNewSuggestionQuery();
  // Guards against a stale suggestion (or failure note) landing after the
  // dialog's been reopened — e.g. closed and reopened while the first fetch
  // was still in flight — clobbering whatever the second open's fetch found,
  // or worse, text the operator already started editing.
  const whatsNewSuggestionRequestIdRef = useRef(0);

  const handleOpenAppStoreReviewDialog = () => {
    const requestId = ++whatsNewSuggestionRequestIdRef.current;
    setWhatsNewText("");
    setWhatsNewSuggestionNote(null);
    setIsConfirmingAppStoreReview(true);

    // Fires only now, on open — not automatically/on a poll — since this
    // calls an LLM server-side and costs real tokens.
    fetchIosWhatsNewSuggestion()
      .unwrap()
      .then(response => {
        if (whatsNewSuggestionRequestIdRef.current !== requestId) return;
        if (response.suggestion) {
          setWhatsNewText(response.suggestion);
        } else {
          setWhatsNewSuggestionNote(WHATS_NEW_NO_NEW_COMMITS_NOTE);
        }
      })
      .catch(() => {
        if (whatsNewSuggestionRequestIdRef.current !== requestId) return;
        // A nice-to-have prefill failing shouldn't block or interrupt the
        // submit flow — no error toast, just an explanation next to the
        // now-empty, still-fully-editable field.
        setWhatsNewSuggestionNote(WHATS_NEW_SUGGESTION_FAILED_NOTE);
      });
  };

  const handleSubmitAppStoreReview = async () => {
    try {
      await submitAppStoreReview({ whatsNew: whatsNewText.trim() || undefined }).unwrap();
      toast.success(
        "App Store review submitted — Apple's review clock has started. New run should appear in Release History shortly.",
      );
      setIsConfirmingAppStoreReview(false);
    } catch (error) {
      // Same pattern as handleTrigger/handlePromoteAndroid above: leave the
      // dialog open on failure so the operator can see why (e.g. Apple
      // rejecting an unready App Store Connect listing) and retry.
      const message =
        (error as { data?: { message?: string } })?.data?.message ??
        "Failed to submit the app for App Store review. Please try again.";
      toast.error(message);
    }
  };

  // Force-update minimum supported version — a separate ally-be module
  // (app-version, backed by a global_settings row) from everything else on
  // this page, but the natural place for an admin to change it is right next
  // to the versions it's compared against. Takes effect immediately, no
  // deploy, so the confirmation copy below carries the same safety framing
  // as the force-update-version-bump runbook: the target must already be
  // live on the store, which nothing here can verify automatically.
  const { data: currentMinIosVersion, isLoading: isMinIosVersionLoading } =
    useGetMinimumIosVersionQuery();
  const { data: currentMinAndroidVersion, isLoading: isMinAndroidVersionLoading } =
    useGetMinimumAndroidVersionQuery();
  const [updateMinimumAppVersion, { isLoading: isUpdatingMinVersion }] =
    useUpdateMinimumAppVersionMutation();

  const [minIosVersionInput, setMinIosVersionInput] = useState("");
  const [minAndroidVersionInput, setMinAndroidVersionInput] = useState("");
  const [isConfirmingMinVersionUpdate, setIsConfirmingMinVersionUpdate] = useState(false);

  // Seed the fields once the current thresholds arrive — same pattern as
  // Settings.tsx's TurnEndpointingSettings.
  useEffect(() => {
    if (!currentMinIosVersion) return;
    setMinIosVersionInput(currentMinIosVersion.minimumSupportedVersion);
  }, [currentMinIosVersion]);

  useEffect(() => {
    if (!currentMinAndroidVersion) return;
    setMinAndroidVersionInput(currentMinAndroidVersion.minimumSupportedVersion);
  }, [currentMinAndroidVersion]);

  const trimmedMinIosVersion = minIosVersionInput.trim();
  const trimmedMinAndroidVersion = minAndroidVersionInput.trim();

  // Format + safety-ceiling validation: never allow a target above the version this page
  // even knows was built yet (a stricter check than the runbook's own "must be live" gate,
  // which nothing here can verify — but a version that hasn't even been built definitely
  // isn't live, so this much is always safe to enforce automatically).
  const minIosVersionError =
    trimmedMinIosVersion === ""
      ? null
      : !isValidVersionFormat(trimmedMinIosVersion)
        ? "Enter a version in X.Y.Z format (e.g. 1.23.16)."
        : versions?.ios.marketingVersion &&
            isVersionGreaterThan(trimmedMinIosVersion, versions.ios.marketingVersion)
          ? `Cannot exceed the current build (${versions.ios.marketingVersion}) — that version may not even be published yet.`
          : null;
  const minAndroidVersionError =
    trimmedMinAndroidVersion === ""
      ? null
      : !isValidVersionFormat(trimmedMinAndroidVersion)
        ? "Enter a version in X.Y.Z format (e.g. 1.23.16)."
        : versions?.android.versionName &&
            isVersionGreaterThan(trimmedMinAndroidVersion, versions.android.versionName)
          ? `Cannot exceed the current build (${versions.android.versionName}) — that version may not even be published yet.`
          : null;

  const isIosMinVersionChanged =
    trimmedMinIosVersion !== "" &&
    trimmedMinIosVersion !== currentMinIosVersion?.minimumSupportedVersion &&
    !minIosVersionError;
  const isAndroidMinVersionChanged =
    trimmedMinAndroidVersion !== "" &&
    trimmedMinAndroidVersion !== currentMinAndroidVersion?.minimumSupportedVersion &&
    !minAndroidVersionError;
  const hasMinVersionChange = isIosMinVersionChanged || isAndroidMinVersionChanged;

  const handleOpenMinVersionDialog = () => {
    // Re-seed from the latest known thresholds every time the dialog opens,
    // in case an edit was left half-typed and abandoned on a previous open.
    if (currentMinIosVersion) setMinIosVersionInput(currentMinIosVersion.minimumSupportedVersion);
    if (currentMinAndroidVersion) {
      setMinAndroidVersionInput(currentMinAndroidVersion.minimumSupportedVersion);
    }
    setIsConfirmingMinVersionUpdate(true);
  };

  const handleUpdateMinimumVersion = async () => {
    if (!hasMinVersionChange) return;
    try {
      await updateMinimumAppVersion({
        ios: isIosMinVersionChanged ? trimmedMinIosVersion : undefined,
        android: isAndroidMinVersionChanged ? trimmedMinAndroidVersion : undefined,
      }).unwrap();
      toast.success(
        "Minimum supported app version updated — affected users will see the force-update screen on next launch.",
      );
      setIsConfirmingMinVersionUpdate(false);
    } catch (error) {
      const message =
        (error as { data?: { message?: string } })?.data?.message ??
        "Failed to update the minimum supported app version. Please try again.";
      toast.error(message);
    }
  };

  return (
    <div className="h-full font-primary flex flex-col overflow-y-auto custom-scrollbar">
      <div>
        <h1 className="text-2xl text-typography-900 font-secondary">Mobile Releases</h1>
        <p className="text-sm text-typography-700 mt-1">
          What's live, what's in progress, and what needs your attention — for both platforms.
        </p>
      </div>

      {/* Release Overview — always visible above the tabs below, so the five
          questions this page exists to answer (what's live on each platform,
          is a release running, is anything waiting on me, what's next) never
          require scrolling or picking a tab. */}
      <div className="flex flex-col gap-4 mt-5 shrink-0">
        <div className="flex flex-wrap gap-4">
          <PlatformStatusCard
            platform="Android"
            isLoading={isVersionsLoading}
            isError={isVersionsError}
            liveVersion={versions?.android.versionName ?? null}
            liveVersionSuffix={
              versions?.android.versionCode ? `(${versions.android.versionCode})` : null
            }
            lastReleaseDate={androidLastReleaseDate}
            footnote="Reflects the version committed on master — confirm it's actually published in Play Console before treating it as live."
          />
          <PlatformStatusCard
            platform="iOS"
            isLoading={isVersionsLoading}
            isError={isVersionsError}
            liveVersion={versions?.ios.marketingVersion ?? null}
            lastReleaseDate={iosLastReleaseDate}
            statusTag={testflightStatusDisplay}
            statusLabel="TestFlight"
            statusContext={
              testflightStatus?.buildVersion ? `Build ${testflightStatus.buildVersion}` : null
            }
            footnote="Reflects the version committed on master — confirm it's actually published in App Store Connect before treating it as live."
          />
          <NextCheckPanel
            isVersionsLoading={isVersionsLoading}
            isVersionsError={isVersionsError}
            nextEligibleCheckAt={versions?.nextEligibleCheckAt ?? null}
            isReleaseInProgress={releaseInProgress}
          />
        </div>

        <RecommendedActionBanner
          action={recommendedAction}
          onSubmitReview={handleOpenAppStoreReviewDialog}
        />

        {!isVersionsLoading &&
          !isVersionsError &&
          !isRunsLoading &&
          !isRunsError &&
          versions?.android.versionName && (
            <div>
              <h3 className="text-sm font-medium text-typography-900 mb-2">
                Current Android build's pipeline
              </h3>
              <AndroidReleasePipeline
                androidVersionName={versions.android.versionName}
                androidVersionCode={versions.android.versionCode}
                lastBuildRun={lastAndroidBuildRun}
                lastPromoteRun={lastAndroidPromoteRun}
                productionStatus={androidProductionStatus}
                isProductionStatusLoading={isAndroidProductionStatusLoading}
                isProductionStatusError={isAndroidProductionStatusError}
                currentMinAndroidVersion={currentMinAndroidVersion?.minimumSupportedVersion}
                isMinAndroidVersionLoading={isMinAndroidVersionLoading}
                onUpdateMinVersion={handleOpenMinVersionDialog}
              />
            </div>
          )}

        {!isTestflightStatusLoading &&
          !isTestflightStatusError &&
          testflightStatus?.buildVersion && (
            <div>
              <h3 className="text-sm font-medium text-typography-900 mb-2">
                Current iOS build's pipeline
              </h3>
              <IosReleasePipeline
                testflightStatus={testflightStatus}
                matchingSubmission={matchingSubmission}
                isMatchingSubmissionUnknown={isAppStoreSubmissionStatusUnknown}
                buildUploadedDate={currentBuildUploadedDate}
                currentMinIosVersion={currentMinIosVersion?.minimumSupportedVersion}
                isMinIosVersionLoading={isMinIosVersionLoading}
                onUpdateMinVersion={handleOpenMinVersionDialog}
              />
            </div>
          )}

        {/* Action area — grouped by risk, not all equally weighted. Release
            actions use a lighter "tertiary" treatment for the routine
            internal-track trigger and a "danger--tertiary" outline (colour
            without a solid block) for the two real-production actions.
            Force-update lives in its own group since it's a safety knob, not
            a release step. */}
        <div className="flex flex-col gap-3 pt-1">
          <div className="flex items-center gap-2 flex-wrap">
            {(isTriggering || isPromotingAndroid || isSubmittingAppStoreReview) && (
              <Spinner
                size="sm"
                showLabel
                label={
                  isTriggering ? "Dispatching…" : isPromotingAndroid ? "Promoting…" : "Submitting…"
                }
              />
            )}
          </div>
          <div>
            <p className="text-xs tracking-wide text-typography-600 mb-1.5">Release actions</p>
            <div className="flex flex-wrap gap-2">
              <TooltipProvider>
                <Tooltip label="Immediately dispatches the scheduled release pipeline — skips the 48h cadence wait, but tests still have to be green and there still have to be new commits to ship.">
                  <span className="inline-flex max-sm:w-full max-sm:[&_button]:w-full">
                    <Button
                      variant="secondary"
                      disabled={isTriggering}
                      onClick={() => setIsConfirmingTrigger(true)}
                    >
                      Trigger release now
                    </Button>
                  </span>
                </Tooltip>
              </TooltipProvider>
              <TooltipProvider>
                <Tooltip label="Promotes the current internal-track Android build to the Play Store production track at a staged rollout percentage you choose. Real users start receiving it.">
                  <span className="inline-flex max-sm:w-full max-sm:[&_button]:w-full">
                    <Button
                      variant="danger"
                      disabled={
                        isPromotingAndroid ||
                        isVersionsLoading ||
                        isVersionsError ||
                        !versions?.android.versionName
                      }
                      onClick={handleOpenAndroidPromotionDialog}
                    >
                      Promote Android to Production
                    </Button>
                  </span>
                </Tooltip>
              </TooltipProvider>
              <TooltipProvider>
                <Tooltip label="Submits the current iOS build for Apple's full App Store review — real public distribution, not TestFlight. Assumes the App Store Connect listing is already ready.">
                  <span className="inline-flex max-sm:w-full max-sm:[&_button]:w-full">
                    <Button
                      variant="danger"
                      disabled={
                        isSubmittingAppStoreReview ||
                        isTestflightStatusLoading ||
                        isTestflightStatusError ||
                        !testflightStatus?.buildVersion
                      }
                      onClick={handleOpenAppStoreReviewDialog}
                    >
                      Submit for Full App Store Review
                    </Button>
                  </span>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
          <div>
            <p className="text-xs tracking-wide text-typography-600 mb-1.5">
              Force-update settings
            </p>
            <div className="flex flex-wrap gap-2">
              <TooltipProvider>
                <Tooltip label="Raises the minimum app version users are allowed to run — anyone below it sees a non-dismissable force-update screen on next launch, effective immediately.">
                  <span className="inline-flex max-sm:w-full max-sm:[&_button]:w-full">
                    <Button variant="secondary" onClick={handleOpenMinVersionDialog}>
                      Update Minimum Version
                    </Button>
                  </span>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed history, one platform/concern per tab — kept below the
          fold on purpose, since none of it is needed to answer "what's live"
          or "what should I do next" above. */}
      <div className="mt-6 flex-1 min-h-0">
        <Tabs
          label="Mobile release history sections"
          value={HISTORY_TABS[tabIndex].id}
          onValueChange={id => setTabIndex(HISTORY_TABS.findIndex(t => t.id === id))}
          items={[
            {
              value: HISTORY_TABS[0].id,
              label: HISTORY_TABS[0].label,
              content: (
                <AndroidReleasesTab
                  runs={runs}
                  isRunsLoading={isRunsLoading}
                  isRunsFetching={isRunsFetching}
                  isRunsError={isRunsError}
                />
              ),
            },
            {
              value: HISTORY_TABS[1].id,
              label: HISTORY_TABS[1].label,
              content: (
                <IosTestflightTab
                  currentBuildId={testflightStatus?.buildId}
                  testflightHistory={testflightHistory}
                  isTestflightHistoryLoading={isTestflightHistoryLoading}
                  isTestflightHistoryError={isTestflightHistoryError}
                  runs={runs}
                  isRunsLoading={isRunsLoading}
                  isRunsFetching={isRunsFetching}
                  isRunsError={isRunsError}
                />
              ),
            },
            {
              value: HISTORY_TABS[2].id,
              label: HISTORY_TABS[2].label,
              content: (
                <AppStoreSubmissionsTab
                  submissions={appStoreReviewHistory}
                  isLoading={isAppStoreReviewHistoryLoading}
                  isError={isAppStoreReviewHistoryError}
                  currentVersionString={testflightStatus?.buildVersion}
                  runs={runs}
                  isRunsLoading={isRunsLoading}
                  isRunsFetching={isRunsFetching}
                  isRunsError={isRunsError}
                />
              ),
            },
            {
              value: HISTORY_TABS[3].id,
              label: HISTORY_TABS[3].label,
              content: (
                <ReleaseHistoryTab
                  runs={runs}
                  isRunsLoading={isRunsLoading}
                  isRunsFetching={isRunsFetching}
                  isRunsError={isRunsError}
                />
              ),
            },
          ]}
        />
      </div>

      {isConfirmingTrigger && (
        <ActionConfirmationPopup
          isOpen={isConfirmingTrigger}
          onClose={() => setIsConfirmingTrigger(false)}
          title="Trigger mobile release now?"
          description="This immediately dispatches the scheduled release pipeline instead of waiting for its next automatic check. It still only ships something if there are new commits since the last release and tests are green."
          primaryButton={{
            label: isTriggering ? "Dispatching…" : "Trigger release",
            onClick: () => void handleTrigger(),
            disabled: isTriggering,
          }}
          secondaryButton={{
            label: en.common.cancel,
            onClick: () => setIsConfirmingTrigger(false),
            disabled: isTriggering,
          }}
        >
          {releaseInProgress && (
            <p className="text-sm text-warning-text mt-2">
              A release appears to be running right now — triggering another one may overlap with
              it. Check Release History before proceeding.
            </p>
          )}
        </ActionConfirmationPopup>
      )}

      {isConfirmingAndroidPromotion && (
        <ActionConfirmationPopup
          isOpen={isConfirmingAndroidPromotion}
          onClose={() => setIsConfirmingAndroidPromotion(false)}
          title="Promote Android to production?"
          description={`This promotes the current Android build to the **production** track for real Play Store users, starting at ${androidRolloutPercentage}% rollout. This is separate from — and more consequential than — the internal release trigger above.`}
          primaryButton={{
            label: isPromotingAndroid ? "Promoting…" : "Promote to production",
            onClick: () => void handlePromoteAndroid(),
            disabled:
              isPromotingAndroid ||
              !isAndroidRolloutPercentageValid ||
              androidWhatsNewText.length > WHATS_NEW_MAX_LENGTH,
          }}
          secondaryButton={{
            label: en.common.cancel,
            onClick: () => setIsConfirmingAndroidPromotion(false),
            disabled: isPromotingAndroid,
          }}
        >
          <div className="w-full mt-2 flex flex-col gap-4">
            {isAndroidAlreadyPromoted && (
              <p className="text-sm text-warning-text">
                This build ({versions?.android.versionName}) may already be promoted to production —
                last promotion:{" "}
                {lastAndroidPromoteRun?.runStartedAt
                  ? formatDateTime(lastAndroidPromoteRun.runStartedAt)
                  : "unknown time"}
                . Promoting again will re-submit it, which is fine if you're only raising the
                rollout percentage.
              </p>
            )}
            <Field
              id="android-promotion-rollout-percentage"
              label="Rollout percentage"
              error={
                isAndroidRolloutPercentageValid
                  ? undefined
                  : `Enter a whole number between ${MIN_ROLLOUT_PERCENTAGE} and ${MAX_ROLLOUT_PERCENTAGE}.`
              }
            >
              <NumberField
                min={MIN_ROLLOUT_PERCENTAGE}
                max={MAX_ROLLOUT_PERCENTAGE}
                value={Number.isNaN(androidRolloutPercentage) ? null : androidRolloutPercentage}
                disabled={isPromotingAndroid}
                decrementLabel="Decrease rollout percentage"
                incrementLabel="Increase rollout percentage"
                onValueChange={value => setAndroidRolloutPercentage(value === null ? NaN : value)}
              />
            </Field>
            <Field
              id="android-promotion-whats-new"
              label="What's New (optional)"
              hint={
                androidWhatsNewText.length > WHATS_NEW_MAX_LENGTH
                  ? `${androidWhatsNewText.length}/${WHATS_NEW_MAX_LENGTH} characters — trim it before promoting.`
                  : androidWhatsNewSuggestionNote
                    ? `${androidWhatsNewSuggestionNote} Shown on the Play Store production listing.`
                    : "Shown on the Play Store production listing. Google Play doesn't carry release notes over from the internal track automatically, so leaving this blank promotes with none at all."
              }
              error={
                androidWhatsNewText.length > WHATS_NEW_MAX_LENGTH ? "Check this field" : undefined
              }
            >
              <Textarea
                placeholder={
                  isFetchingAndroidWhatsNewSuggestion
                    ? "Generating a suggestion from recent commits…"
                    : "e.g. Bug fixes and performance improvements"
                }
                value={androidWhatsNewText}
                onChange={e => setAndroidWhatsNewText(e.target.value)}
                disabled={isPromotingAndroid || isFetchingAndroidWhatsNewSuggestion}
                rows={4}
              />
            </Field>
          </div>
        </ActionConfirmationPopup>
      )}

      {isConfirmingAppStoreReview && (
        <ActionConfirmationPopup
          isOpen={isConfirmingAppStoreReview}
          onClose={() => setIsConfirmingAppStoreReview(false)}
          title="Submit for full App Store review?"
          description="This submits the app for Apple's **full App Store review** — real public distribution, not TestFlight. It assumes the App Store Connect listing (screenshots, description, export compliance, etc.) is already fully prepared for the current version; if it isn't, Apple will reject the submission. Release is set to **automatic**: the moment Apple approves it, it goes live to every real App Store user — there is no second click to stop it once Apple says yes. This is the most consequential action on this page."
          primaryButton={{
            label: isSubmittingAppStoreReview ? "Submitting…" : "Submit for review",
            onClick: () => void handleSubmitAppStoreReview(),
            disabled: isSubmittingAppStoreReview || whatsNewText.length > WHATS_NEW_MAX_LENGTH,
          }}
          secondaryButton={{
            label: en.common.cancel,
            onClick: () => setIsConfirmingAppStoreReview(false),
            disabled: isSubmittingAppStoreReview,
          }}
        >
          <div className="w-full mt-2 flex flex-col gap-3">
            {iosAlreadySubmittedWarning && (
              <p className="text-sm text-warning-text">{iosAlreadySubmittedWarning}</p>
            )}
            <Field
              id="ios-app-store-review-whats-new"
              label="What's New in This Version (optional)"
              hint={
                whatsNewText.length > WHATS_NEW_MAX_LENGTH
                  ? `${whatsNewText.length}/${WHATS_NEW_MAX_LENGTH} characters — trim it before submitting.`
                  : whatsNewSuggestionNote
                    ? `${whatsNewSuggestionNote} ${WHATS_NEW_HELPER_TEXT}`
                    : WHATS_NEW_HELPER_TEXT
              }
              error={whatsNewText.length > WHATS_NEW_MAX_LENGTH ? "Check this field" : undefined}
            >
              <Textarea
                placeholder={
                  isFetchingWhatsNewSuggestion
                    ? "Generating a suggestion from recent commits…"
                    : "e.g. Bug fixes and performance improvements"
                }
                value={whatsNewText}
                onChange={e => setWhatsNewText(e.target.value)}
                disabled={isSubmittingAppStoreReview || isFetchingWhatsNewSuggestion}
                rows={4}
              />
            </Field>
          </div>
        </ActionConfirmationPopup>
      )}

      {isConfirmingMinVersionUpdate && (
        <ActionConfirmationPopup
          isOpen={isConfirmingMinVersionUpdate}
          onClose={() => setIsConfirmingMinVersionUpdate(false)}
          title="Update minimum supported app version?"
          description="This takes effect **immediately, with no deploy** — any user below this version sees a non-dismissable force-update screen on next launch. Setting a version **above** what's actually published on the App Store / Play Store locks out **every** user on that platform onto a version they can't yet download. Confirm the target version is genuinely live on the store before proceeding."
          primaryButton={{
            label: isUpdatingMinVersion ? "Updating…" : "Update minimum version",
            onClick: () => void handleUpdateMinimumVersion(),
            disabled: isUpdatingMinVersion || !hasMinVersionChange,
          }}
          secondaryButton={{
            label: en.common.cancel,
            onClick: () => setIsConfirmingMinVersionUpdate(false),
            disabled: isUpdatingMinVersion,
          }}
        >
          <div className="w-full mt-2 flex flex-col gap-4">
            <Field
              id="min-ios-version"
              label="Minimum iOS version"
              hint={
                minIosVersionError
                  ? minIosVersionError
                  : currentMinIosVersion
                    ? `Current: ${currentMinIosVersion.minimumSupportedVersion}`
                    : "Loading current threshold…"
              }
              error={minIosVersionError ? (minIosVersionError ?? "") : undefined}
            >
              <Input
                value={minIosVersionInput}
                onChange={e => setMinIosVersionInput(e.target.value)}
                disabled={isUpdatingMinVersion}
              />
            </Field>
            <Field
              id="min-android-version"
              label="Minimum Android version"
              hint={
                minAndroidVersionError
                  ? minAndroidVersionError
                  : currentMinAndroidVersion
                    ? `Current: ${currentMinAndroidVersion.minimumSupportedVersion}`
                    : "Loading current threshold…"
              }
              error={minAndroidVersionError ? (minAndroidVersionError ?? "") : undefined}
            >
              <Input
                value={minAndroidVersionInput}
                onChange={e => setMinAndroidVersionInput(e.target.value)}
                disabled={isUpdatingMinVersion}
              />
            </Field>
          </div>
        </ActionConfirmationPopup>
      )}
    </div>
  );
};
