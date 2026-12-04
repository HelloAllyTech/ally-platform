import React from "react";

import { Tick } from "@icons";
import { motion } from "framer-motion";
import { toast } from "sonner";

import { en } from "@constants";
import type { RoadmapIdeaStage } from "@types";

import { StageBucket, stageForPick } from "./StageMenu";
import { useSetRoadmapItemStageMutation } from "../../../api/roadmapV2Flow";
import { motionTransition, useReducedMotionPreference } from "../../../motion";
import { StripStep, stageStrip } from "../utils/stageStrip";

/** What the strip needs to set a card's stage by hand: the same pick the stage menu makes. */
export interface TrackerEdit {
  code: string;
  /** The stage worked out from the facts, so picking it undoes a hand-set one. */
  autoStage?: RoadmapIdeaStage;
}

interface TrackerProps {
  /** The one stage (US-01); `ideaStageOf(item)` gives it. */
  stage: RoadmapIdeaStage;
  /** Phone: thin segments and the stage word, not labelled steps (§4.17). */
  compact?: boolean;
  /** Given, each other stage is a button that sets the stage by hand, as the stage menu does. */
  edit?: TrackerEdit;
}

const errorMessage = (error: unknown): string | undefined => {
  const data = (error as { data?: { message?: unknown } } | undefined)?.data;
  return typeof data?.message === "string" ? data.message : undefined;
};

/** The laptop and tablet strip's button: a word, with a hover tint. */
const WORD_BUTTON =
  "inline-flex cursor-pointer items-center gap-1 rounded px-1 text-typography-secondary hover:bg-neutral-100 hover:text-typography-primary";

/**
 * The phone strip's button: the whole segment's width and 44 px tall, with the thin bar drawn
 * inside it, so the bar looks the same but a thumb can hit it (2026-12-04).
 */
const SEGMENT_BUTTON =
  "group flex h-11 w-full cursor-pointer items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:cursor-wait disabled:opacity-60";

/**
 * One stage you can move the card to: the same call, and the same words, as the stage menu. It
 * saves at once, with no confirm step, and says so in a toast, on a phone as on a laptop.
 */
const StepButton: React.FC<{
  step: StripStep;
  edit: TrackerEdit;
  className?: string;
  children: React.ReactNode;
}> = ({ step, edit, className = WORD_BUTTON, children }) => {
  const copy = en.roadmapV2;
  const [save, { isLoading }] = useSetRoadmapItemStageMutation();
  return (
    <button
      type="button"
      disabled={isLoading}
      aria-label={copy.stageStrip.moveTo(step.label)}
      title={copy.stageStrip.moveTo(step.label)}
      className={className}
      onClick={async () => {
        try {
          await save({
            code: edit.code,
            stage: stageForPick(step.stage as StageBucket, edit.autoStage),
          }).unwrap();
          toast.success(copy.stageMenu.saved(step.label));
        } catch (error) {
          toast.error(errorMessage(error) ?? copy.stageMenu.failed);
        }
      }}
    >
      {children}
    </button>
  );
};

/**
 * The card's stage strip: Draft · To build · Building · Released, then Not pursuing and Archived as
 * the other ways it can end. These are the hand-set stages (the stage menu's choices, and the
 * Queue's tabs), so a card says its stage the same way everywhere. A list with text, never dots
 * alone ("Stage 3 of 6: Building"), so a screen reader hears what the eye sees. Given `edit`, each
 * stage but the current one moves the card there by hand.
 *
 * Motion: the connector fills left to right and the current dot scales in from 80% (§4.18
 * "Tracker advances"). Reduced motion lands on the same filled state with a fade.
 */
export const Tracker: React.FC<TrackerProps> = ({ stage, compact = false, edit }) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2;
  const steps = stageStrip(stage);
  const total = steps.length;

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        <ol className="flex flex-1 items-center gap-1" aria-label={copy.trackerLabel}>
          {steps.map((step, index) => {
            // `bg-current` + `text-primary-600`, not `bg-primary-600`: in dark mode the background
            // role stays solid navy (right for a button) while the text role lifts to a light blue
            // that reads on #161616, and a progress fill needs the second.
            const bar = step.state === "todo" ? "bg-neutral-200" : "bg-current text-primary-600";
            const label = (
              <span className="sr-only">
                {copy.trackerStep(index + 1, total, step.label)}
                {step.state === "current" ? `, ${copy.trackerStepCurrent}` : ""}
                {step.state === "done" ? `, ${copy.trackerStepDone}` : ""}
              </span>
            );
            // Given `edit`, each stage but Draft and the current one is a 44 px button around its bar,
            // as on a laptop; the stage's position is still read out as a list item.
            if (edit && step.stage !== "draft" && step.state !== "current") {
              return (
                <li key={step.stage} className="flex-1">
                  {label}
                  <StepButton step={step} edit={edit} className={SEGMENT_BUTTON}>
                    <span
                      className={`block h-1.5 w-full rounded-full group-hover:opacity-70 ${bar}`}
                      aria-hidden
                    />
                  </StepButton>
                </li>
              );
            }
            return (
              <li key={step.stage} className={`h-1.5 flex-1 rounded-full ${bar}`}>
                {label}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <ol className="flex flex-wrap items-center gap-y-1 text-xs" aria-label={copy.trackerLabel}>
      {steps.map((step, index) => {
        const previous = steps[index - 1];
        const body = (
          <>
            {step.state === "done" && <Tick size={12} aria-hidden />}
            {step.state === "current" && (
              <motion.span
                className="inline-block h-2 w-2 rounded-full bg-current text-primary-600"
                initial={reduced ? { opacity: 0 } : { scale: 0.8 }}
                animate={reduced ? { opacity: 1 } : { scale: 1 }}
                transition={motionTransition("slow", "expressive", reduced)}
                aria-hidden
              />
            )}
            <span>
              <span className="sr-only">{copy.trackerStep(index + 1, total, "")}</span>
              {step.label}
              {step.state === "current" && (
                <span className="sr-only">{`, ${copy.trackerStepCurrent}`}</span>
              )}
            </span>
          </>
        );
        const movable = !!edit && step.stage !== "draft" && step.state !== "current";
        return (
          <li key={step.stage} className="flex items-center">
            {index > 0 &&
              (step.exit ? (
                // The endings sit apart from the road: a gap, then a thin rule before the first.
                <span
                  className={`block ${previous?.exit ? "mx-2" : "mx-3 h-4 w-px bg-border-light"}`}
                  aria-hidden
                />
              ) : (
                <span
                  className="relative mx-1.5 block h-0.5 w-5 overflow-hidden rounded bg-neutral-200 sm:w-8"
                  aria-hidden
                >
                  {step.state !== "todo" && (
                    <motion.span
                      className="absolute inset-0 origin-left bg-current text-primary-600"
                      initial={reduced ? { opacity: 0 } : { scaleX: 0 }}
                      animate={reduced ? { opacity: 1 } : { scaleX: 1 }}
                      transition={motionTransition("slow", "expressive", reduced)}
                    />
                  )}
                </span>
              ))}
            {movable && edit ? (
              <StepButton step={step} edit={edit}>
                {body}
              </StepButton>
            ) : (
              <span
                className={`inline-flex items-center gap-1 ${
                  step.state === "current"
                    ? "font-semibold text-typography-primary"
                    : step.state === "done"
                      ? "text-typography-primary"
                      : "text-typography-secondary"
                }`}
              >
                {body}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
};
