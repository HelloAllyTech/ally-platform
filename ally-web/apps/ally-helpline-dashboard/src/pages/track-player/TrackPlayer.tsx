import { FC, useCallback, useEffect, useRef, useState } from "react";

import { motion } from "framer-motion";
import { I18nextProvider, useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { useGetLearnTrackDetailQuery, useStartTrackItemMutation } from "@api";
import { NoResults } from "@assets";
import { FallbackUI } from "@components";
import { ErrorBoundary } from "@components/error-boundary/ErrorBoundary";
import { LearnerTour, itemTourKey } from "@components/learner-tour";
import { ROUTES } from "@constants";
import { ANALYTICS_EVENTS, ANALYTICS_PROPS } from "@constants/analyticsEvents";
import { useAnalytics } from "@hooks";
import {
  StartTrackItemResponse,
  TrackBlocker,
  TrackItemCompletionResult,
  TrackItemStatus,
  TrackItemType,
} from "@types";

import { CelebrationKind, CelebrationOverlay } from "./components/CelebrationOverlay";
import { LockedItemNotice } from "./components/LockedItemNotice";
import { PlayerBottomNav } from "./components/PlayerBottomNav";
import { AnnotationItemPlayer } from "./components/players/annotation/AnnotationItemPlayer";
import { isCardsArticle } from "./components/players/articleExperience";
import { ArticleItemPlayer } from "./components/players/ArticleItemPlayer";
import { BranchingScenarioPlayer } from "./components/players/BranchingScenarioPlayer";
import { isStoryScenario } from "./components/players/branchingStory";
import { BucketSortPlayer } from "./components/players/BucketSortPlayer";
import { GameItemPlayer } from "./components/players/GameItemPlayer";
import { JournalItemPlayer } from "./components/players/JournalItemPlayer";
import { QuizItemPlayer } from "./components/players/quiz/QuizItemPlayer";
import { RoleplayItemPlayer } from "./components/players/RoleplayItemPlayer";
import { VideoItemPlayer } from "./components/players/VideoItemPlayer";
import { PlayerTopBar } from "./components/PlayerTopBar";
import { DiscussionThread } from "./discussion/DiscussionThread";
import { DISCUSSION_POST_QUERY_PARAM } from "./discussion/discussionUtils";
import { useCourseI18n } from "./useCourseI18n";
import { useTrackPlayerNavigation } from "./useTrackPlayerNavigation";

/** Arrow-key page turning must not fire while the learner is typing. */
const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "INPUT" ||
    target.tagName === "SELECT"
  );
};

/**
 * The server refuses to start an item the course has not opened yet with a
 * 400 whose message says it is locked. Exported for unit testing.
 */
export const isLockedItemError = (error: unknown): boolean => {
  const e = error as { status?: unknown; data?: { message?: unknown } } | null;
  const message = e?.data?.message;
  return e?.status === 400 && typeof message === "string" && /locked/i.test(message);
};

/**
 * Full-screen, page-turner Track 2.0 player. Loads the track detail, starts
 * the current item to fetch its content payload, renders the type-specific
 * player, and gates Next on the item's completion signal. Section/track
 * completion triggers the celebration overlays.
 */
export const TrackPlayer: FC = () => {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { trackId = "", itemId = "" } = useParams<{ trackId: string; itemId: string }>();
  // `?post=<id>` — set by a discussion-reply notification; the thread
  // scrolls to and flashes that post.
  const [searchParams] = useSearchParams();
  const highlightPostId = searchParams.get(DISCUSSION_POST_QUERY_PARAM);

  const {
    data: track,
    isError: isTrackError,
    refetch: refetchTrack,
  } = useGetLearnTrackDetailQuery({ trackId, languageCode: i18n.language }, { skip: !trackId });
  // The whole player reads in the course's language (see useCourseI18n):
  // our own strings below and every child under the provider at the bottom.
  const courseI18n = useCourseI18n(track?.languageCode);
  const { t } = useTranslation(undefined, { i18n: courseI18n });
  const [startTrackItem] = useStartTrackItemMutation();

  // Items completed in this player session (drives Next gating optimistically).
  const [justCompleted, setJustCompleted] = useState<Set<string>>(new Set());
  const [celebration, setCelebration] = useState<CelebrationKind | null>(null);
  const [isPendingTrackCompletion, setIsPendingTrackCompletion] = useState(false);

  const nav = useTrackPlayerNavigation(track, trackId, itemId, justCompleted);
  const { track: trackEvent } = useAnalytics();

  // Section analytics. A section is "opened" when the player lands in it, and
  // its first item "started" once that item has loaded. Each is sent once per
  // arrival, not on every re-render or when the learner moves within a section.
  const currentSectionId = nav.current?.sectionId;
  const currentSectionIndex = nav.flat
    .map(entry => entry.sectionId)
    .filter((id, i, ids) => ids.indexOf(id) === i)
    .indexOf(currentSectionId ?? "");
  const openedSectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentSectionId || openedSectionRef.current === currentSectionId) return;
    openedSectionRef.current = currentSectionId;
    trackEvent(ANALYTICS_EVENTS.COURSE_SECTION_OPENED, {
      [ANALYTICS_PROPS.COURSE_ID]: trackId,
      [ANALYTICS_PROPS.SECTION_ID]: currentSectionId,
      [ANALYTICS_PROPS.SECTION_INDEX]: currentSectionIndex,
    });
  }, [currentSectionId, currentSectionIndex, trackId, trackEvent]);

  // Direction-aware slide: +1 forward, -1 backward.
  const directionRef = useRef(1);
  const prevIndexRef = useRef(nav.currentIndex);
  useEffect(() => {
    if (nav.currentIndex !== prevIndexRef.current) {
      directionRef.current = nav.currentIndex > prevIndexRef.current ? 1 : -1;
      prevIndexRef.current = nav.currentIndex;
    }
  }, [nav.currentIndex]);

  // Per-item start payload.
  const [payload, setPayload] = useState<StartTrackItemResponse | null>(null);
  // Which item `payload` belongs to: for one render after navigating, the old
  // item's payload is still here under the new item's id.
  const [payloadItemId, setPayloadItemId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  // The item is not open yet for this learner: show what to finish first.
  const [isLocked, setIsLocked] = useState(false);
  // Held in a ref so a new refetch identity never re-runs the item load.
  const refetchTrackRef = useRef(refetchTrack);
  refetchTrackRef.current = refetchTrack;
  const [isLoadingItem, setIsLoadingItem] = useState(false);

  const loadItem = useCallback(async () => {
    if (!itemId) return;
    setIsLoadingItem(true);
    setLoadError(false);
    setIsLocked(false);
    setPayload(null);
    setPayloadItemId(null);
    try {
      const data = await startTrackItem({ itemId }).unwrap();
      setPayload(data);
      setPayloadItemId(itemId);
    } catch (error) {
      if (isLockedItemError(error)) {
        setIsLocked(true);
        // The course detail may predate the lock; refresh it for the reason.
        refetchTrackRef.current?.();
      } else {
        setLoadError(true);
      }
    } finally {
      setIsLoadingItem(false);
    }
  }, [itemId, startTrackItem]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  const firstItemReportedRef = useRef<string | null>(null);
  useEffect(() => {
    const entry = nav.current;
    if (!payload || payloadItemId !== itemId || !entry || entry.item.id !== itemId) return;
    if (entry.indexInSection !== 0 || firstItemReportedRef.current === itemId) return;
    firstItemReportedRef.current = itemId;
    trackEvent(ANALYTICS_EVENTS.COURSE_SECTION_FIRST_ITEM_STARTED, {
      [ANALYTICS_PROPS.COURSE_ID]: trackId,
      [ANALYTICS_PROPS.SECTION_ID]: entry.sectionId,
      [ANALYTICS_PROPS.SECTION_INDEX]: currentSectionIndex,
      [ANALYTICS_PROPS.ITEM_ID]: itemId,
      [ANALYTICS_PROPS.ITEM_TYPE]: payload.type,
    });
  }, [payload, payloadItemId, itemId, nav, trackId, currentSectionIndex, trackEvent]);

  const handleCompletion = useCallback(
    (result: TrackItemCompletionResult) => {
      if (!result.completed) return;
      setJustCompleted(prev => new Set(prev).add(itemId));
      if (result.trackCompleted) {
        if (nav.current?.item.hasDiscussion) {
          setIsPendingTrackCompletion(true);
        } else {
          setCelebration("track");
        }
      } else if (result.sectionCompleted) {
        setCelebration("section");
      }
    },
    [itemId, nav],
  );

  const goNextOrOverview = useCallback(() => {
    if (isPendingTrackCompletion && !nav.hasNext) {
      setCelebration("track");
      return;
    }
    if (nav.hasNext) nav.goNext();
    else nav.exitToOverview();
  }, [nav, isPendingTrackCompletion]);

  // A cards article pages itself: its own back/next, arrow keys and swipe
  // turn its cards, so the course's bottom nav, arrow keys and item swipe
  // stand down while it is current. It ends on its own way on.
  const isCardsItem =
    !!payload && payload.type === TrackItemType.ARTICLE && isCardsArticle(payload);

  // Keyboard arrows for page turning.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (isCardsItem) return;
      if (e.key === "ArrowRight" && nav.canAdvance && nav.hasNext) nav.goNext();
      if (e.key === "ArrowLeft" && nav.hasPrev) nav.goPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav, isCardsItem]);

  // What the learner must finish before this item opens: the server's own
  // reason when it sent one (only on the first locked item), else the
  // earliest unfinished item before this one.
  const lockedBlocker = (): TrackBlocker | null => {
    if (nav.current?.item.blockedBy) return nav.current.item.blockedBy;
    const earlier = nav.flat
      .slice(0, Math.max(nav.currentIndex, 0))
      .find(
        entry =>
          entry.item.status !== TrackItemStatus.COMPLETED && !justCompleted.has(entry.item.id),
      );
    if (!earlier) return null;
    return {
      itemId: earlier.item.id,
      title: earlier.item.title,
      type: earlier.item.type,
      reasons: [{ code: "NOT_FINISHED" }],
      action: "OPEN",
    };
  };

  const sectionItems = nav.current
    ? nav.flat.filter(f => f.sectionId === nav.current?.sectionId)
    : [];

  const alreadyCompleted =
    nav.current?.item.status === TrackItemStatus.COMPLETED || justCompleted.has(itemId);

  // The discussion is appended beneath the item inside one scroll container:
  // each player keeps its own full-height layout and inner scroll, and the
  // thread is reached by scrolling past it. The wrapper depends only on the
  // item's flag (so the player never remounts when the thread appears); the
  // thread itself waits until the item content has loaded.
  const hasDiscussion = nav.current?.item.hasDiscussion === true;
  const isItemReady = !!payload && !loadError && !isLoadingItem;
  // A story scenario plays full-screen: no course nav under it. Its endings
  // and its paused screen carry their own way on (Continue course / Back to
  // course), and the top bar keeps the close button and progress.
  const hideBottomNav =
    (isItemReady &&
      payload?.type === TrackItemType.BRANCHING_SCENARIO &&
      isStoryScenario(payload)) ||
    (isItemReady && isCardsItem);

  const renderItem = () => {
    if (isLocked) {
      return <LockedItemNotice blocker={lockedBlocker()} onGoToBlocker={nav.goToItem} />;
    }
    if (loadError) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-typography-700">{t("tracks2.player.loadFailed")}</p>
          <Button onClick={loadItem}>{t("tracks2.player.retry")}</Button>
        </div>
      );
    }
    if (isLoadingItem || !payload || !nav.current) {
      return (
        <div className="flex h-full items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-500" />
        </div>
      );
    }

    switch (payload.type) {
      case TrackItemType.ARTICLE:
        return (
          <ArticleItemPlayer
            payload={payload}
            itemId={itemId}
            alreadyCompleted={alreadyCompleted}
            onCompleted={handleCompletion}
            title={nav.current.item.title}
            description={nav.current.item.description ?? null}
            sectionTitle={nav.current.sectionTitle}
            onRequestNext={goNextOrOverview}
          />
        );
      case TrackItemType.VIDEO:
        return (
          <VideoItemPlayer
            payload={payload}
            itemId={itemId}
            trackId={trackId}
            alreadyCompleted={alreadyCompleted}
            languageCode={track?.languageCode}
            onCompleted={handleCompletion}
          />
        );
      case TrackItemType.JOURNAL:
        return (
          <JournalItemPlayer
            payload={payload}
            itemId={itemId}
            alreadyCompleted={alreadyCompleted}
            onCompleted={handleCompletion}
          />
        );
      case TrackItemType.QUIZ:
        return (
          <QuizItemPlayer
            payload={payload}
            itemId={itemId}
            onCompleted={handleCompletion}
            onRequestNext={goNextOrOverview}
            languageCode={track?.languageCode}
          />
        );
      case TrackItemType.ANNOTATED_ARTIFACT:
        return (
          <AnnotationItemPlayer
            payload={payload}
            itemId={itemId}
            alreadyCompleted={alreadyCompleted}
            onCompleted={handleCompletion}
          />
        );
      case TrackItemType.GAME:
        return <GameItemPlayer payload={payload} itemId={itemId} onCompleted={handleCompletion} />;
      case TrackItemType.BRANCHING_SCENARIO:
        return (
          <BranchingScenarioPlayer
            payload={payload}
            itemId={itemId}
            onCompleted={handleCompletion}
            onRequestNext={goNextOrOverview}
            onBackToCourse={nav.exitToOverview}
          />
        );
      case TrackItemType.BUCKET_SORT:
        return (
          <BucketSortPlayer
            payload={payload}
            itemId={itemId}
            onCompleted={handleCompletion}
            onRequestNext={goNextOrOverview}
          />
        );
      case TrackItemType.ROLEPLAY:
      case TrackItemType.CASE:
        return (
          <RoleplayItemPlayer
            payload={payload}
            item={nav.current.item}
            trackId={trackId}
            alreadyCompleted={alreadyCompleted}
            onMovedOn={goNextOrOverview}
          />
        );
      default:
        return null;
    }
  };

  const completedCount = nav.flat.filter(
    f => f.item.status === TrackItemStatus.COMPLETED || justCompleted.has(f.item.id),
  ).length;

  // The track detail fetch backs everything below (nav.current, section
  // titles, progress) — on failure there is no partial view worth showing,
  // so the whole player screen is replaced with a retry state rather than
  // leaving the per-item spinner (renderItem's own fallback) spinning
  // forever with nothing to trigger a refetch.
  if (isTrackError) {
    return (
      <div className="fixed inset-0 z-40 flex h-[100dvh] w-full items-center justify-center bg-white font-primary">
        <FallbackUI
          icon={<NoResults />}
          mainMessage={t("tracks2.player.trackLoadFailed")}
          description={t("tracks2.player.trackLoadFailedDescription")}
          button={{ text: t("tracks2.player.retry"), onClick: refetchTrack }}
        />
      </div>
    );
  }

  return (
    <I18nextProvider i18n={courseI18n}>
      <div className="fixed inset-0 z-40 flex h-[100dvh] w-full flex-col bg-white font-primary">
        <PlayerTopBar
          sectionTitle={nav.current?.sectionTitle ?? ""}
          itemTitle={nav.current?.item.title ?? ""}
          itemDescription={nav.current?.item.description ?? null}
          sectionItems={sectionItems}
          currentItemId={itemId}
          overallPct={nav.overallPct}
          onExit={nav.exitToOverview}
          onSegmentClick={nav.goToItem}
        />

        <div className="min-h-0 flex-1 overflow-hidden">
          {/* A slide-in on arrival, and nothing else. The next item is never
                held back waiting for this one to animate out, and the frame
                never starts hidden: if an animation stalls (it has, on a
                finished Cards article) the learner sees the item, a few
                pixels off, rather than a blank page. */}
          <motion.div
            key={itemId}
            data-testid="track-item-frame"
            initial={{ x: directionRef.current * 40 }}
            animate={{ x: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            drag={isCardsItem ? false : "x"}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.15}
            onDragEnd={(_, info) => {
              if (info.offset.x < -80 && nav.canAdvance && nav.hasNext) nav.goNext();
              else if (info.offset.x > 80 && nav.hasPrev) nav.goPrev();
            }}
            className="h-full min-h-0"
          >
            {hasDiscussion ? (
              <div
                data-testid="track-item-scroll"
                className="h-full min-h-0 touch-pan-y overflow-y-auto"
              >
                <div className="min-h-0">
                  <ErrorBoundary variant="panel" resetKey={itemId}>
                    {renderItem()}
                  </ErrorBoundary>
                </div>
                {isItemReady && (
                  <ErrorBoundary variant="panel" resetKey={`discussion-${itemId}`}>
                    <DiscussionThread itemId={itemId} highlightPostId={highlightPostId} />
                  </ErrorBoundary>
                )}
              </div>
            ) : nav.current?.item.type === TrackItemType.BUCKET_SORT ? (
              <div
                data-testid="track-item-scroll"
                className="h-full min-h-0 touch-pan-y overflow-y-auto"
              >
                <ErrorBoundary variant="panel" resetKey={itemId}>
                  {renderItem()}
                </ErrorBoundary>
              </div>
            ) : (
              <ErrorBoundary variant="panel" resetKey={itemId}>
                {renderItem()}
              </ErrorBoundary>
            )}
          </motion.div>
        </div>

        {!hideBottomNav && (
          <PlayerBottomNav
            hasPrev={nav.hasPrev}
            hasNext={nav.hasNext}
            canAdvance={nav.canAdvance}
            onPrev={nav.goPrev}
            onNext={goNextOrOverview}
            isLastItem={!nav.hasNext}
          />
        )}

        {/* First time this learner meets this kind of item: a two-card tour
              (OPP-0508), once the item has loaded and nothing else is up. */}
        <LearnerTour
          tourKey={isItemReady && payload && !celebration ? itemTourKey(payload.type) : null}
        />

        <CelebrationOverlay
          kind={celebration}
          completedCount={completedCount}
          onContinue={() => {
            setCelebration(null);
            goNextOrOverview();
          }}
          onBackToLearn={() => {
            setCelebration(null);
            navigate(`${ROUTES.LEARN}?tab=courses`);
          }}
        />
      </div>
    </I18nextProvider>
  );
};

export default TrackPlayer;
