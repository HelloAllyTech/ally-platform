import {
  FC,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { I18nextProvider, useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router-dom";

import { Button, RichText, Textarea } from "@ally-ui-mono/design-system";
import {
  CourseChatMessage,
  useAskCourseChatMutation,
  useEnrollTrackMutation,
  useGetCourseChatThreadQuery,
  useGetLearnTrackDetailQuery,
  useSaveCourseChatPlaceMutation,
} from "@api";
import { ROUTES, buildTrackItemRoute, buildTrackRoute } from "@constants";
import { useCourseChatAccess, useUser } from "@hooks";
import { TrackDetailItem, TrackItemStatus, TrackItemType } from "@types";

import { AllyBubble, LearnerBubble, NextMove, StepFailed, StepLoading } from "./Bubbles";
import { ChatSection, EarlierParts } from "./EarlierParts";
import { serverMessage } from "./serverMessage";
import { ActivityStep } from "./steps/ActivityStep";
import { ArticleStep } from "./steps/ArticleStep";
import { JournalStep } from "./steps/JournalStep";
import { QuizStep } from "./steps/QuizStep";
import { StepProps } from "./steps/stepTypes";
import { useCourseI18n } from "../track-player/useCourseI18n";

/** The longest message a learner can send (the server enforces the same). */
const MESSAGE_MAX = 1000;
/** How long after a press new content still counts as what that press revealed (a graded quiz can take a while). */
const REVEAL_WINDOW_MS = 20_000;
/** How much of what came before stays above the newly revealed content. */
const REVEAL_CONTEXT_PX = 24;

const stepFor = (type: TrackItemType): FC<StepProps> => {
  switch (type) {
    case TrackItemType.ARTICLE:
      return ArticleStep;
    case TrackItemType.QUIZ:
      return QuizStep;
    case TrackItemType.JOURNAL:
      return JournalStep;
    default:
      return ActivityStep;
  }
};

/** Ally's messages that a reading shows in its own place, not with the typed questions. */
const PLACED_BY_STEP = new Set(["think_first", "check_in", "check_answer"]);

interface FlatItem {
  item: TrackDetailItem;
  sectionTitle: string;
  /** Which section the part is in, and where in it (both from 0). */
  sectionIndex: number;
  indexInSection: number;
}

/**
 * A course taken as one conversation. The course itself is unchanged: this screen reads the same
 * course, opens and completes each part through the same learner routes as the step-by-step
 * player, and shares its progress. Only the way the course is told is different.
 */
const CourseChat: FC = () => {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useUser();
  const { trackId = "" } = useParams<{ trackId: string }>();
  const { hasChat, isLoading: isAccessLoading } = useCourseChatAccess();
  const allowed = hasChat(trackId);

  const {
    data: track,
    isLoading: isTrackLoading,
    refetch: refetchTrack,
  } = useGetLearnTrackDetailQuery({ trackId, languageCode: i18n.language }, { skip: !trackId });
  const { data: thread, isError: isThreadError } = useGetCourseChatThreadQuery(
    { trackId },
    { skip: !trackId || !allowed },
  );
  // The whole chat reads in the language the course is being read in, as the step-by-step player
  // does: our own words here and every question, result and player underneath.
  const courseI18n = useCourseI18n(track?.languageCode);
  const { t } = useTranslation(undefined, { i18n: courseI18n });
  const [enrollTrack, { isLoading: isEnrolling }] = useEnrollTrackMutation();
  const [savePlace] = useSaveCourseChatPlaceMutation();
  const [ask, { isLoading: isAsking }] = useAskCourseChatMutation();

  const sections = useMemo<ChatSection[]>(() => track?.sections ?? [], [track]);
  const flat = useMemo<FlatItem[]>(
    () =>
      sections.flatMap((section, sectionIndex) =>
        section.items.map((item, indexInSection) => ({
          item,
          sectionTitle: section.title,
          sectionIndex,
          indexInSection,
        })),
      ),
    [sections],
  );

  /** The part the conversation is on. Null until the course and the saved place are both known. */
  const [currentId, setCurrentId] = useState<string | null>(null);
  const stepRef = useRef(0);
  const [initialStep, setInitialStep] = useState(0);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [askProblem, setAskProblem] = useState<string | null>(null);
  /**
   * Whether the learner had already done some of the course when they opened the chat this time.
   * Decided once, so the greeting does not change under them as they finish their first part.
   */
  const [returning, setReturning] = useState<boolean | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const positioned = useRef(false);
  const partOnScreen = useRef<string | null>(null);
  const lastPressAt = useRef(0);
  const pressOffset = useRef<number | null>(null);

  // Pick up where the learner left off: the saved place if it is still to do, otherwise the next
  // open part after it, otherwise anything skipped earlier, otherwise (everything done) the end.
  useEffect(() => {
    if (currentId || !track?.enrolled || flat.length === 0 || (!thread && !isThreadError)) return;
    const notDone = (f: FlatItem) => f.item.status === TrackItemStatus.UNLOCKED;
    const savedIndex = flat.findIndex(
      f => f.item.id === thread?.place?.itemId && f.item.status !== TrackItemStatus.LOCKED,
    );
    const saved = savedIndex >= 0 ? flat[savedIndex] : null;
    const pick =
      saved && notDone(saved)
        ? saved
        : // The saved part is finished: carry on forwards from it before going back to anything skipped.
          (flat.slice(savedIndex + 1).find(notDone) ??
          flat.find(notDone) ??
          saved ??
          flat.at(-1) ??
          null);
    if (!pick) return;
    const step = pick.item.id === thread?.place?.itemId ? (thread?.place?.step ?? 0) : 0;
    stepRef.current = step;
    setInitialStep(step);
    setCurrentId(pick.item.id);
  }, [currentId, track, flat, thread, isThreadError]);

  useEffect(() => {
    if (returning !== null || !track) return;
    setReturning(track.enrolled && flat.some(f => f.item.status === TrackItemStatus.COMPLETED));
  }, [returning, track, flat]);

  const currentIndex = flat.findIndex(f => f.item.id === currentId);
  const current = currentIndex >= 0 ? flat[currentIndex] : null;
  const nextItem = currentIndex >= 0 ? (flat[currentIndex + 1] ?? null) : null;
  const hasNext = Boolean(nextItem && nextItem.item.status !== TrackItemStatus.LOCKED);
  const allDone = flat.length > 0 && flat.every(f => f.item.status === TrackItemStatus.COMPLETED);

  const goTo = useCallback(
    (itemId: string) => {
      stepRef.current = 0;
      setInitialStep(0);
      setCurrentId(itemId);
      setAskProblem(null);
      void savePlace({ trackId, place: { itemId, step: 0 } });
    },
    [savePlace, trackId],
  );

  /**
   * Move on, but only to a part the course has opened. What is on screen can be a moment behind
   * the server (a part unlocks when the one before it is completed), so when the next part still
   * looks locked the course is read again before deciding; a locked part is never opened.
   */
  const goNext = useCallback(async () => {
    if (!nextItem) return;
    let unlocked = nextItem.item.status !== TrackItemStatus.LOCKED;
    if (!unlocked) {
      const fresh = await refetchTrack();
      unlocked = (fresh.data?.sections ?? [])
        .flatMap(section => section.items)
        .some(item => item.id === nextItem.item.id && item.status !== TrackItemStatus.LOCKED);
    }
    if (unlocked) goTo(nextItem.item.id);
  }, [goTo, nextItem, refetchTrack]);

  const onStep = useCallback(
    (step: number) => {
      stepRef.current = step;
      if (currentId) void savePlace({ trackId, place: { itemId: currentId, step } });
    },
    [currentId, savePlace, trackId],
  );

  const messagesHere = useMemo(
    () => (thread?.messages ?? []).filter(m => m.itemId === currentId),
    [thread, currentId],
  );

  const askedAt = useCallback(
    (step: number, andLater = false): ReactNode => {
      const mine = messagesHere.filter(
        (m: CourseChatMessage) =>
          // Ally's question before a reading and the check-in after it are placed by the reading.
          !PLACED_BY_STEP.has(m.kind ?? "") &&
          (andLater ? m.step >= step || m.step === 0 : m.step === step && m.step !== 0),
      );
      if (mine.length === 0) return null;
      return (
        <>
          {mine.map(m =>
            m.role === "learner" ? (
              <LearnerBubble key={m.id}>{m.text}</LearnerBubble>
            ) : (
              <AllyBubble key={m.id} testId="ally-answer">
                <p className="whitespace-pre-wrap">{m.text}</p>
              </AllyBubble>
            ),
          )}
        </>
      );
    },
    [messagesHere],
  );

  // A question to Ally and its answer are short: keep the end in view.
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messagesHere.length, pending]);

  // Opening the chat lands on the latest thing shown. Moving to another part afterwards brings
  // that part's opening line to the top, so the learner reads it from its start.
  useLayoutEffect(() => {
    if (!currentId) return;
    partOnScreen.current = currentId;
    if (!positioned.current) {
      positioned.current = true;
      endRef.current?.scrollIntoView?.({ block: "end" });
      return;
    }
    scrollerRef.current
      ?.querySelector('[data-testid="part-intro"]')
      ?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [currentId]);

  // Pressing something (Continue, Next question, Submit) reveals more below. Bring the start of
  // what it revealed into view, so the learner never has to scroll to find it. Only growth that
  // follows a press counts: a picture finishing loading must not move someone who is reading,
  // and scrolling by hand cancels it.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content || typeof ResizeObserver === "undefined") return undefined;
    let height = content.offsetHeight;
    let part = partOnScreen.current;
    const observer = new ResizeObserver(() => {
      const before = height;
      height = content.offsetHeight;
      if (part !== partOnScreen.current) {
        part = partOnScreen.current;
        return;
      }
      if (height <= before || Date.now() - lastPressAt.current > REVEAL_WINDOW_MS) return;
      const from = Math.min(before, pressOffset.current ?? before);
      scroller.scrollTo?.({ top: Math.max(0, from - REVEAL_CONTEXT_PX), behavior: "smooth" });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const send = async () => {
    const text = draft.trim();
    if (!text || !currentId || isAsking) return;
    setAskProblem(null);
    setPending(text);
    setDraft("");
    try {
      await ask({ trackId, itemId: currentId, text, step: stepRef.current }).unwrap();
    } catch (error) {
      // Nothing was saved: give the words back so they are not lost.
      setDraft(text);
      setAskProblem(serverMessage(error) ?? t("courseChat.ask.failed"));
    } finally {
      setPending(null);
    }
  };

  const askAlly = useCallback<StepProps["askAlly"]>(
    async ({ kind, text, about, step }) => {
      if (!currentId) return null;
      setAskProblem(null);
      // What the learner tapped or wrote shows at once, as their own message.
      if (text && kind !== "check_answer") setPending(text);
      try {
        const result = await ask({ trackId, itemId: currentId, kind, text, about, step }).unwrap();
        return result.answer;
      } catch (error) {
        // Ally speaking first is a bonus: when it fails, the reading simply carries on.
        if (text) setAskProblem(serverMessage(error) ?? t("courseChat.active.failed"));
        return null;
      } finally {
        setPending(null);
      }
    },
    [ask, currentId, t, trackId],
  );

  const enroll = async () => {
    try {
      await enrollTrack({ trackId, languageCode: i18n.language }).unwrap();
    } catch (error) {
      setAskProblem(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  if (!trackId) return <Navigate to={ROUTES.LEARN} replace />;
  // Chat courses are turned on per organisation: without it, this is the step-by-step course.
  if (!isAccessLoading && !allowed) return <Navigate to={buildTrackRoute(trackId)} replace />;

  const Step = current ? stepFor(current.item.type) : null;
  const doneCount = flat.filter(f => f.item.status === TrackItemStatus.COMPLETED).length;
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const hereSection = current ? sections[current.sectionIndex] : null;
  const sectionLeft = hereSection
    ? hereSection.items.filter(item => item.status !== TrackItemStatus.COMPLETED).length
    : 0;
  /** The part finished most recently, for "last time you finished…". */
  const lastDone = flat
    .filter(f => f.item.completedAt)
    .sort((a, b) => (a.item.completedAt! < b.item.completedAt! ? 1 : -1))
    .at(0);
  /**
   * A section has just been finished: the conversation is on the first part of a later section
   * and everything in the one before it is done.
   */
  const sectionBefore =
    current && current.indexInSection === 0 && current.sectionIndex > 0
      ? sections[current.sectionIndex - 1]
      : null;
  const finishedSection =
    sectionBefore &&
    current?.item.status !== TrackItemStatus.COMPLETED &&
    sectionBefore.items.length > 0 &&
    sectionBefore.items.every(item => item.status === TrackItemStatus.COMPLETED)
      ? sectionBefore
      : null;

  return (
    <I18nextProvider i18n={courseI18n}>
      <div className="flex h-dvh flex-col bg-background-50" data-testid="course-chat">
        <header className="shrink-0 border-b border-border-light bg-white">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
            <Button variant="ghost" size="sm" onClick={() => navigate(ROUTES.LEARN)}>
              {t("courseChat.header.back")}
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-typography-900">{track?.title ?? ""}</p>
              {flat.length > 0 && (
                <p className="text-xs text-typography-700" data-testid="course-chat-progress">
                  {sections.length > 1 && current
                    ? t("courseChat.section.progress", {
                        section: current.sectionIndex + 1,
                        sections: sections.length,
                        done: doneCount,
                        total: flat.length,
                      })
                    : t("courseChat.header.progress", { done: doneCount, total: flat.length })}
                </p>
              )}
            </div>
            <Button variant="link" size="sm" onClick={() => navigate(buildTrackRoute(trackId))}>
              {t("courseChat.header.classic")}
            </Button>
          </div>
          {flat.length > 0 && (
            <div
              className="h-1 bg-neutral-200"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={flat.length}
              aria-valuenow={doneCount}
            >
              <div
                className="h-1 bg-primary-500 transition-all"
                style={{ width: `${(doneCount / flat.length) * 100}%` }}
              />
            </div>
          )}
        </header>

        <main
          ref={scrollerRef}
          className="min-h-0 flex-1 overflow-y-auto"
          onClickCapture={event => {
            lastPressAt.current = Date.now();
            // Where the pressed button sat in the conversation: what it reveals starts there.
            const content = contentRef.current;
            const pressed = event.target instanceof Element ? event.target : null;
            pressOffset.current =
              content && pressed && content.contains(pressed)
                ? pressed.getBoundingClientRect().top - content.getBoundingClientRect().top
                : null;
          }}
          onWheel={() => {
            lastPressAt.current = 0;
          }}
          onTouchMove={() => {
            lastPressAt.current = 0;
          }}
        >
          <div ref={contentRef} className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-6">
            {isTrackLoading || isAccessLoading ? (
              <StepLoading />
            ) : !track ? (
              <StepFailed onRetry={() => void refetchTrack()} />
            ) : (
              <>
                {returning ? (
                  // Coming back: where they left off and what is next, not the course blurb again.
                  <AllyBubble testId="course-welcome-back">
                    <p className="font-semibold">
                      {firstName
                        ? t("courseChat.welcomeBack.title", { name: firstName })
                        : t("courseChat.welcomeBack.titleNoName")}
                    </p>
                    <p className="mt-1 text-typography-700">
                      {lastDone &&
                        `${t("courseChat.welcomeBack.lastDone", { title: lastDone.item.title })} `}
                      {current &&
                        !allDone &&
                        `${t("courseChat.welcomeBack.nextUp", { title: current.item.title })} `}
                      {sectionLeft > 0 &&
                        !allDone &&
                        t("courseChat.welcomeBack.sectionLeft", { count: sectionLeft })}
                    </p>
                    {track.description && (
                      <div className="mt-2">
                        <Button variant="link" size="sm" onClick={() => setAboutOpen(!aboutOpen)}>
                          {aboutOpen ? t("courseChat.hideAbout") : t("courseChat.aboutCourse")}
                        </Button>
                        {aboutOpen && (
                          <div className="mt-1 text-typography-700">
                            <RichText content={track.description} size="responsive" />
                          </div>
                        )}
                      </div>
                    )}
                  </AllyBubble>
                ) : (
                  <AllyBubble testId="course-welcome">
                    <p className="font-semibold">
                      {firstName
                        ? t("courseChat.hello", { name: firstName, title: track.title })
                        : t("courseChat.welcome", { title: track.title })}
                    </p>
                    {track.description && (
                      // The course description is rich text, as on the course page.
                      <div className="mt-1 text-typography-700">
                        <RichText content={track.description} size="responsive" />
                      </div>
                    )}
                    <p className="mt-2 text-sm text-typography-700">{t("courseChat.howItWorks")}</p>
                  </AllyBubble>
                )}

                {!track.enrolled && flat.length > 0 && (
                  <NextMove
                    label={t("courseChat.start")}
                    onClick={() => void enroll()}
                    disabled={isEnrolling}
                    hint={askProblem}
                    testId="start-course"
                  />
                )}

                {flat.length === 0 && (
                  <AllyBubble testId="course-empty">
                    <p>{t("courseChat.empty")}</p>
                  </AllyBubble>
                )}

                {/* What is already behind the learner: a line a section, and this section's parts. */}
                {track.enrolled && current && (
                  <EarlierParts sections={sections} currentItemId={current.item.id} onOpen={goTo} />
                )}

                {/* A section just finished: mark the moment before the next one starts. */}
                {track.enrolled && finishedSection && current && (
                  <div
                    className="ml-9 rounded-2xl border border-success-300 bg-success-50 px-4 py-3"
                    data-testid="section-done"
                  >
                    <p className="font-semibold text-success-800">
                      <span aria-hidden>{"\u2713"} </span>
                      {t("courseChat.section.done", { number: current.sectionIndex })}
                    </p>
                    <p className="mt-1 text-typography-900">
                      {t("courseChat.section.doneBody", {
                        title: finishedSection.title,
                        count: finishedSection.items.length,
                      })}{" "}
                      {t("courseChat.section.next", { title: current.sectionTitle })}
                    </p>
                  </div>
                )}

                {track.enrolled && current && Step && (
                  <>
                    <AllyBubble testId="part-intro">
                      <p className="text-xs font-medium uppercase tracking-wide text-typography-700">
                        {current.sectionTitle} ·{" "}
                        {t("courseChat.section.partOf", {
                          current: current.indexInSection + 1,
                          total: hereSection?.items.length ?? flat.length,
                        })}
                      </p>
                      <p className="mt-1 font-semibold">{current.item.title}</p>
                      {current.item.description && (
                        <p className="mt-1 text-typography-700">{current.item.description}</p>
                      )}
                      {current.item.hasDiscussion && (
                        <div className="mt-2">
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => navigate(buildTrackItemRoute(trackId, current.item.id))}
                          >
                            {t("courseChat.discussion")}
                          </Button>
                        </div>
                      )}
                    </AllyBubble>
                    <Step
                      // A new part is a new conversation step: start it clean.
                      key={current.item.id}
                      trackId={trackId}
                      item={current.item}
                      languageCode={track.languageCode}
                      initialStep={initialStep}
                      onStep={onStep}
                      onNext={() => void goNext()}
                      hasNext={hasNext}
                      askedAt={askedAt}
                      messages={messagesHere}
                      askAlly={askAlly}
                    />
                    {/* Where the course itself leaves the next part open, the learner may come back to this one. */}
                    {hasNext && nextItem && current.item.status !== TrackItemStatus.COMPLETED && (
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => goTo(nextItem.item.id)}
                          data-testid="skip-for-now"
                        >
                          {t("courseChat.skipForNow")}
                        </Button>
                      </div>
                    )}
                  </>
                )}

                {pending && (
                  <>
                    <LearnerBubble>{pending}</LearnerBubble>
                    <StepLoading />
                  </>
                )}

                {track.enrolled && allDone && (
                  <AllyBubble testId="course-complete">
                    <p className="font-semibold">{t("courseChat.complete.title")}</p>
                    <p className="mt-1 text-typography-700">{t("courseChat.complete.body")}</p>
                    <div className="mt-3">
                      <Button variant="secondary" onClick={() => navigate(ROUTES.LEARN)}>
                        {t("courseChat.complete.back")}
                      </Button>
                    </div>
                  </AllyBubble>
                )}
              </>
            )}
            <div ref={endRef} />
          </div>
        </main>

        {track?.enrolled && current && (
          <footer className="shrink-0 border-t border-border-light bg-white">
            <form
              className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-4 py-3"
              onSubmit={event => {
                event.preventDefault();
                void send();
              }}
            >
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Textarea
                    value={draft}
                    onChange={event => setDraft(event.target.value.slice(0, MESSAGE_MAX))}
                    onKeyDown={event => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    rows={1}
                    autoGrow
                    maxRows={4}
                    placeholder={t("courseChat.ask.placeholder")}
                    aria-label={t("courseChat.ask.placeholder")}
                    data-testid="ask-input"
                  />
                </div>
                <Button type="submit" disabled={isAsking || draft.trim().length === 0}>
                  {t("courseChat.ask.send")}
                </Button>
              </div>
              <p className="text-xs text-typography-700" role={askProblem ? "alert" : undefined}>
                {askProblem ?? t("courseChat.ask.note")}
              </p>
            </form>
          </footer>
        )}
      </div>
    </I18nextProvider>
  );
};

export default CourseChat;
