import { FC, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useRecordBranchingResultMutation, useStartTrackItemMutation } from "@api";
import {
  BranchingChoice,
  BranchingNode,
  BranchingOutcomeTone,
  BranchingRecapRun,
  BranchingResult,
  StartBranchingScenarioItemPayload,
  TrackItemCompletionResult,
  TrackItemType,
} from "@types";

import { timeUntilRound } from "./branchingRound";
import { isStoryScenario, storyPhotoFor } from "./branchingStory";

interface BranchingScenarioPlayerProps {
  payload: StartBranchingScenarioItemPayload;
  itemId: string;
  onCompleted: (result: TrackItemCompletionResult) => void;
  onRequestNext: () => void;
  /** Leave to the course overview. Unlike `onRequestNext` this never moves to the next, possibly locked, item. */
  onBackToCourse: () => void;
  /**
   * Play the classic card layout even when the scenario asks for the story
   * one, for a host (an inline card) that can't give the story the full screen.
   */
  forceClassic?: boolean;
}

const OUTCOME_STYLES: Record<BranchingOutcomeTone, string> = {
  POSITIVE: "bg-green-100 text-green-800",
  MIXED: "bg-yellow-100 text-yellow-800",
  NEGATIVE: "bg-red-100 text-red-800",
};

const PRIMARY_BUTTON =
  "rounded-full bg-primary-500 px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-600 max-md:min-h-11";

const SECONDARY_BUTTON =
  "rounded-full border border-border-light px-6 py-2 text-sm font-medium text-typography-700 hover:bg-background-50 max-md:min-h-11";

/** The lone button of a one-choice scene. */
const CONTINUE_BUTTON =
  "inline-flex items-center gap-2 rounded-full bg-primary-500 px-6 py-2.5 text-base font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-50 max-md:min-h-11";

/** When the next round opens and what the learner reached this round. */
interface PausedRound {
  nextRoundAt: string | null;
  recap: BranchingRecapRun[];
}

const isEnding = (node: BranchingNode) => !node.choices || node.choices.length === 0;

/**
 * Branching scenario: the learner reads a scene, picks a reply, and lives the
 * consequence. The whole story is played locally; only the ids of the choices
 * made go to the server at an ending, and its response — not anything computed
 * here — decides the score, pass/fail and attempts left.
 *
 * Running out of attempts is a pause, not a dead end: the learner sees a recap
 * of what they reached, and once `nextRoundAt` passes a fresh round of
 * attempts opens (a trainer can open it sooner). The item stays incomplete and
 * the next item stays locked meanwhile; the server owns all of that.
 *
 * A choice is final (no way back): the point is to feel the consequence of a
 * decision, and a back button would turn it into trial and error.
 *
 * A STORY scenario plays full-screen: each scene's photo (or the last one seen,
 * see `storyPhotoFor`) beside a reading panel. The exhausted/recap screen
 * stays in the classic layout either way.
 */
export const BranchingScenarioPlayer: FC<BranchingScenarioPlayerProps> = ({
  payload: initialPayload,
  itemId,
  onCompleted,
  onRequestNext,
  onBackToCourse,
  forceClassic = false,
}) => {
  const { t } = useTranslation();
  const [recordResult, { isLoading: isRecording }] = useRecordBranchingResultMutation();
  const [startTrackItem, { isLoading: isStarting }] = useStartTrackItemMutation();
  // Held locally so a new round can swap in a fresh start payload without a reload.
  const [payload, setPayload] = useState(initialPayload);
  const nodesById = useMemo(() => new Map(payload.nodes.map(n => [n.id, n])), [payload.nodes]);

  const [currentId, setCurrentId] = useState(payload.startNodeId);
  const [path, setPath] = useState<BranchingChoice[]>([]);
  const [result, setResult] = useState<BranchingResult | null>(null);
  const [attemptsExhausted, setAttemptsExhausted] = useState(false);
  const [recordFailed, setRecordFailed] = useState(false);
  const [endingsReached, setEndingsReached] = useState(payload.endingsReached);
  const [paused, setPaused] = useState<PausedRound | null>(
    initialPayload.exhausted
      ? { nextRoundAt: initialPayload.nextRoundAt, recap: initialPayload.recap }
      : null,
  );
  const [newRoundFailed, setNewRoundFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pausedHeadingRef = useRef<HTMLHeadingElement>(null);

  const node = nodesById.get(currentId);
  const totalEndings = useMemo(() => payload.nodes.filter(isEnding).length, [payload.nodes]);
  const hasPassMark = payload.passScore != null && payload.passScore > 0;
  const replayFree = payload.completed;

  // Move focus to the new scene so a keyboard or screen-reader user lands on
  // what changed instead of on a button that no longer exists.
  useEffect(() => {
    headingRef.current?.focus();
  }, [currentId, result, attemptsExhausted]);

  const isPaused = !!paused;
  useEffect(() => {
    if (isPaused) pausedHeadingRef.current?.focus();
  }, [isPaused]);

  // Minute resolution is plenty for the countdown; wake sooner only to flip to
  // "ready" at the moment the round opens.
  const nextRoundAt = paused?.nextRoundAt ?? null;
  useEffect(() => {
    if (!nextRoundAt) return undefined;
    const remaining = new Date(nextRoundAt).getTime() - Date.now();
    if (remaining <= 0) {
      setNow(Date.now());
      return undefined;
    }
    const timer = setTimeout(() => setNow(Date.now()), Math.min(60_000, remaining + 50));
    return () => clearTimeout(timer);
  }, [nextRoundAt, now]);

  /** Re-read the item's start payload; returns it only if it is this scenario's. */
  const fetchStart = useCallback(async () => {
    const fresh = await startTrackItem({ itemId }).unwrap();
    return fresh.type === TrackItemType.BRANCHING_SCENARIO ? fresh : null;
  }, [itemId, startTrackItem]);

  const resetRun = useCallback(() => {
    setCurrentId(payload.startNodeId);
    setPath([]);
    setResult(null);
    setAttemptsExhausted(false);
    setRecordFailed(false);
  }, [payload.startNodeId]);

  const submitPath = useCallback(
    async (finalPath: BranchingChoice[]) => {
      setRecordFailed(false);
      try {
        const response = await recordResult({
          itemId,
          path: finalPath.map(c => c.id),
        }).unwrap();
        setResult(response);
        setEndingsReached(response.endingsReached);
        if (response.exhausted && !response.passed) {
          setNow(Date.now());
          setPaused({ nextRoundAt: response.nextRoundAt, recap: response.recap });
        }
        if (response.passed || response.itemCompleted) onCompleted(response.completion);
      } catch (error) {
        const message = (error as { data?: { message?: string | string[] } })?.data?.message;
        const text = Array.isArray(message) ? message.join(" ") : message;
        if (text?.includes("used all attempts")) {
          // The start payload carries the recap and when the next round opens.
          try {
            const fresh = await fetchStart();
            if (fresh?.exhausted) {
              setPayload(fresh);
              setNow(Date.now());
              setPaused({ nextRoundAt: fresh.nextRoundAt, recap: fresh.recap });
            } else {
              setAttemptsExhausted(true);
            }
          } catch {
            setAttemptsExhausted(true);
          }
        } else {
          setRecordFailed(true);
          toast.error(t("common.somethingWentWrong"));
        }
      }
    },
    [fetchStart, itemId, onCompleted, recordResult, t],
  );

  const handleChoose = (choice: BranchingChoice) => {
    if (isRecording) return;
    const nextPath = [...path, choice];
    setPath(nextPath);
    setCurrentId(choice.nextNodeId);
    const next = nodesById.get(choice.nextNodeId);
    if (next && isEnding(next)) void submitPath(nextPath);
  };

  const handleStartNewRound = async () => {
    setNewRoundFailed(false);
    try {
      const fresh = await fetchStart();
      if (!fresh) throw new Error("unexpected payload");
      setPayload(fresh);
      setEndingsReached(fresh.endingsReached);
      if (fresh.exhausted) {
        // The server isn't ready yet (clock skew); keep waiting on its time.
        setNow(Date.now());
        setPaused({ nextRoundAt: fresh.nextRoundAt, recap: fresh.recap });
        return;
      }
      setPaused(null);
      setCurrentId(fresh.startNodeId);
      setPath([]);
      setResult(null);
      setAttemptsExhausted(false);
      setRecordFailed(false);
    } catch {
      setNewRoundFailed(true);
    }
  };

  if (paused) {
    const wait = paused.nextRoundAt ? timeUntilRound(paused.nextRoundAt, now) : null;
    const ready = !!paused.nextRoundAt && !wait;
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto flex max-w-[68ch] flex-col gap-4">
            <section className="flex flex-col gap-3 rounded-xl border border-border-light bg-white p-4 sm:p-6">
              <h2
                ref={pausedHeadingRef}
                tabIndex={-1}
                className="text-lg font-semibold text-typography-900 outline-none"
              >
                {t("tracks2.branching.exhaustedHeading")}
              </h2>
              {wait && (
                <p className="text-sm text-typography-700">
                  {t("tracks2.branching.newRoundIn", {
                    time: t(
                      wait.unit === "hour"
                        ? "tracks2.branching.waitHour"
                        : "tracks2.branching.waitMinute",
                      { count: wait.count },
                    ),
                  })}
                </p>
              )}
              <div role="status" className="text-sm font-medium text-green-700">
                {ready ? t("tracks2.branching.newRoundReady") : null}
              </div>
              {newRoundFailed && (
                <p role="alert" className="text-sm text-red-700">
                  {t("tracks2.branching.startNewRoundFailed")}
                </p>
              )}
            </section>

            {paused.recap.length > 0 && (
              <section
                aria-labelledby="branching-recap-heading"
                className="flex flex-col gap-3 rounded-xl border border-border-light bg-white p-4 sm:p-6"
              >
                <h3
                  id="branching-recap-heading"
                  className="text-base font-semibold text-typography-900"
                >
                  {t("tracks2.branching.recapHeading")}
                </h3>
                <ol className="flex flex-col gap-3">
                  {paused.recap.map((run, index) => {
                    const endingNode = nodesById.get(run.endingNodeId);
                    return (
                      <li
                        key={`${run.at}-${index}`}
                        className="flex flex-col gap-2 rounded-lg bg-background-50 p-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium uppercase text-typography-500">
                            {t("tracks2.branching.recapRunLabel", { number: index + 1 })}
                          </span>
                          {endingNode?.outcome && (
                            <span
                              className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${OUTCOME_STYLES[endingNode.outcome]}`}
                            >
                              {t(`tracks2.branching.outcome.${endingNode.outcome}`)}
                            </span>
                          )}
                          {hasPassMark && (
                            <span className="text-xs text-typography-600">
                              {t("tracks2.branching.recapScore", { score: run.score })}
                            </span>
                          )}
                        </div>
                        {endingNode && (
                          <p className="whitespace-pre-wrap text-sm text-typography-800">
                            {endingNode.text}
                          </p>
                        )}
                        {endingNode?.takeaway && (
                          <p className="text-sm text-typography-700">
                            <span className="font-medium">{t("tracks2.branching.takeaway")}: </span>
                            {endingNode.takeaway}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
        </div>

        <div className="flex flex-shrink-0 flex-wrap items-center justify-center gap-3 border-t border-border-light bg-white px-4 py-3">
          {ready && (
            <button
              type="button"
              onClick={() => void handleStartNewRound()}
              disabled={isStarting}
              className={`${PRIMARY_BUTTON} disabled:opacity-50`}
            >
              {t("tracks2.branching.startNewRound")}
            </button>
          )}
          <button
            type="button"
            onClick={onBackToCourse}
            className={ready ? SECONDARY_BUTTON : PRIMARY_BUTTON}
          >
            {t("tracks2.branching.backToCourse")}
          </button>
        </div>
      </div>
    );
  }

  if (!node) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-typography-700">
        {t("tracks2.player.loadFailed")}
      </div>
    );
  }

  const ending = isEnding(node);
  const isStart = currentId === payload.startNodeId && path.length === 0;
  const canContinue = !!result && (result.passed || result.itemCompleted);
  const canRetry =
    !!result && !canContinue && (result.attemptsLeft == null || result.attemptsLeft > 0);
  const outOfAttempts = attemptsExhausted || (!!result && !canContinue && !canRetry);
  const lastChoice = path[path.length - 1];
  const choices = node.choices ?? [];
  const singleChoice = choices.length === 1 ? choices[0] : null;
  // The story stage needs the whole screen; a host that can't give it plays classic.
  const photo =
    !forceClassic && isStoryScenario(payload)
      ? storyPhotoFor(node, payload.nodes, payload.startNodeId, path)
      : null;

  const startNotes = (
    <>
      {isStart && payload.intro && <p className="text-sm text-typography-700">{payload.intro}</p>}

      {isStart && !replayFree && payload.attemptsUsed > 0 && (
        <p className="text-xs text-typography-500">
          {payload.maxAttempts != null
            ? t("tracks2.branching.attemptsLeft", {
                count: Math.max(0, payload.maxAttempts - payload.attemptsUsed),
              })
            : null}
        </p>
      )}

      {isStart && endingsReached.length > 0 && (
        <p className="text-xs text-typography-500">
          {t("tracks2.branching.endingsSeen", {
            seen: endingsReached.length,
            total: totalEndings,
          })}
        </p>
      )}
    </>
  );

  const outcomeBadge = ending && node.outcome && (
    <span
      className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${OUTCOME_STYLES[node.outcome]}`}
    >
      {t(`tracks2.branching.outcome.${node.outcome}`)}
    </span>
  );

  const endingDetails = ending && (
    <>
      {node.takeaway && (
        <div className="rounded-lg bg-background-50 p-3">
          <p className="text-xs font-medium uppercase text-typography-500">
            {t("tracks2.branching.takeaway")}
          </p>
          <p className="mt-1 text-sm text-typography-800">{node.takeaway}</p>
        </div>
      )}

      {result && hasPassMark && !replayFree && (
        <div role="status" className="flex flex-col gap-1 text-sm">
          <p className="font-medium text-typography-900">
            {t("tracks2.branching.scoreVsPass", {
              score: result.score,
              pass: result.passScore ?? payload.passScore,
            })}
          </p>
          <p className={result.passed ? "text-green-700" : "text-typography-600"}>
            {result.passed ? t("tracks2.branching.passed") : t("tracks2.branching.notPassed")}
          </p>
          {result.attemptsLeft != null && !result.passed && (
            <p className="text-typography-500">
              {t("tracks2.branching.attemptsLeft", { count: result.attemptsLeft })}
            </p>
          )}
        </div>
      )}

      {outOfAttempts && (
        <p role="alert" className="text-sm text-typography-700">
          {t("tracks2.branching.attemptsExhausted")}
        </p>
      )}

      {result && (
        <p className="text-xs text-typography-500">
          {t("tracks2.branching.endingsSeen", {
            seen: result.endingsReached.length,
            total: totalEndings,
          })}
        </p>
      )}
    </>
  );

  const endingActions = ending && (
    <>
      {isRecording && (
        <span role="status" className="text-sm text-typography-500">
          {t("tracks2.branching.saving")}
        </span>
      )}
      {recordFailed && (
        <button type="button" onClick={() => void submitPath(path)} className={PRIMARY_BUTTON}>
          {t("tracks2.player.retry")}
        </button>
      )}
      {(canContinue || (replayFree && !!result)) && (
        <button type="button" onClick={onRequestNext} className={PRIMARY_BUTTON}>
          {t("tracks2.branching.continueCourse")}
        </button>
      )}
      {(canRetry || ((canContinue || replayFree) && !!result)) && (
        <button
          type="button"
          onClick={resetRun}
          className={canRetry ? PRIMARY_BUTTON : SECONDARY_BUTTON}
        >
          {canRetry ? t("tracks2.branching.tryAgain") : t("tracks2.branching.playAgain")}
        </button>
      )}
    </>
  );

  /** A scene with one choice is a single "go on" button; pressing it records that choice. */
  const singleChoiceButton = (extraClass: string) =>
    singleChoice && (
      <button
        type="button"
        onClick={() => handleChoose(singleChoice)}
        disabled={isRecording}
        className={`${CONTINUE_BUTTON} ${extraClass}`}
      >
        {singleChoice.text}
        {/* The @assets arrow has a fixed dark fill; the glyph takes the white text colour. */}
        <span aria-hidden="true">→</span>
      </button>
    );

  const choiceList = (buttonClass: string) => (
    <ul className="flex flex-col gap-2" aria-label={t("tracks2.branching.choicesLabel")}>
      {choices.map(choice => (
        <li key={choice.id}>
          <button
            type="button"
            onClick={() => handleChoose(choice)}
            disabled={isRecording}
            className={buttonClass}
          >
            {choice.text}
          </button>
        </li>
      ))}
    </ul>
  );

  const heading = (className: string) => (
    <h2
      id="branching-scene-heading"
      ref={headingRef}
      tabIndex={-1}
      className={`${className} outline-none ${node.title ? "" : "sr-only"}`}
    >
      {node.title || t("tracks2.branching.sceneHeading")}
    </h2>
  );

  if (photo) {
    // Story: the photo is the stage; the scene reads in a panel beside it
    // (a bottom sheet over it on a phone). Endings keep their actions inside
    // the panel, since the course's bottom nav is hidden for a story.
    return (
      <div data-testid="branching-story" className="flex h-full min-h-0 flex-col md:flex-row">
        <div className="relative min-h-[35dvh] flex-1 bg-neutral-100 md:min-h-0 md:w-[61%] md:flex-none">
          <img
            src={photo.url}
            alt={photo.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>

        <section
          aria-labelledby="branching-scene-heading"
          className="relative z-10 -mt-6 flex min-h-0 shrink flex-col gap-4 touch-pan-y overflow-y-auto rounded-t-3xl bg-white px-5 pb-6 pt-6 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] md:mt-0 md:w-[39%] md:flex-none md:rounded-none md:px-11 md:pb-9 md:pt-11 md:shadow-none"
        >
          {startNotes}

          {lastChoice && (
            <p className="border-l-2 border-primary-300 pl-2.5 text-sm italic text-typography-700">
              {t("tracks2.branching.youChose", { choice: lastChoice.text })}
            </p>
          )}

          {outcomeBadge}

          {heading("text-xl font-semibold text-typography-900 md:text-3xl")}

          <p className="whitespace-pre-wrap text-base leading-relaxed text-typography-800 md:text-lg">
            {node.text}
          </p>

          {endingDetails}

          {ending ? (
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-6">{endingActions}</div>
          ) : (
            <div className="mt-auto pt-6">
              {singleChoice
                ? singleChoiceButton("w-full justify-center")
                : choiceList(
                    "w-full rounded-2xl border border-border-light bg-white px-4 py-3 text-left text-base text-typography-900 transition-colors hover:border-primary-500 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-50 max-md:min-h-11",
                  )}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-[68ch] flex-col gap-4">
          {startNotes}

          {lastChoice && (
            <p className="w-fit max-w-full rounded-full bg-primary-50 px-3 py-1 text-xs text-primary-700">
              {t("tracks2.branching.youChose", { choice: lastChoice.text })}
            </p>
          )}

          <section
            aria-labelledby="branching-scene-heading"
            className="flex flex-col gap-4 rounded-xl border border-border-light bg-white p-4 sm:p-6"
          >
            {outcomeBadge}

            {node.image && (
              <img
                src={node.image.url}
                alt={node.image.alt ?? ""}
                className="max-h-72 w-full rounded-lg object-cover"
              />
            )}

            {heading("text-lg font-semibold text-typography-900")}

            <p className="whitespace-pre-wrap text-base text-typography-800">{node.text}</p>

            {endingDetails}

            {!ending &&
              (singleChoice
                ? singleChoiceButton("self-start")
                : choiceList(
                    "w-full rounded-xl border border-border-light bg-white px-4 py-3 text-left text-base text-typography-900 transition-colors hover:border-primary-500 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-50 max-md:min-h-11",
                  ))}
          </section>
        </div>
      </div>

      {ending && (
        <div className="flex flex-shrink-0 flex-wrap items-center justify-center gap-3 border-t border-border-light bg-white px-4 py-3">
          {endingActions}
        </div>
      )}
    </div>
  );
};
