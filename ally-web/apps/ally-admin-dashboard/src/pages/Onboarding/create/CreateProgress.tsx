import React, { createContext, useContext, useEffect } from "react";

import { Check } from "lucide-react";

import { BUILD_COPY } from "./copy";

/**
 * The Create screen's journey, as four steps the builder can see from the first click: choose a
 * start, add your information, make it yours, then try it and turn it on. Every path visits the
 * first and the last; a path may skip the middle two (a template from the library has no reading
 * step, the interview asks its questions in Copilot), and a skipped step reads as skipped, not done.
 */
export const CREATE_STAGES = ["start", "info", "yours", "try"] as const;
export type CreateStage = (typeof CREATE_STAGES)[number];

const ReportStage = createContext<((stage: CreateStage) => void) | null>(null);

/** Given by the Create screen; anywhere else (Tools → Add from a template) nothing listens. */
export const CreateStageProvider = ReportStage.Provider;

/** Tells the Create screen which step this view is, while it is shown. A no-op outside it. */
export const useReportStage = (stage: CreateStage | null): void => {
  const report = useContext(ReportStage);
  useEffect(() => {
    if (report && stage) report(stage);
  }, [report, stage]);
};

const P = BUILD_COPY.progress;

type StepState = "done" | "skipped" | "current" | "upcoming";

export const stepState = (
  step: CreateStage,
  current: CreateStage,
  visited: ReadonlySet<CreateStage>,
): StepState => {
  const at = CREATE_STAGES.indexOf(current);
  const index = CREATE_STAGES.indexOf(step);
  if (index === at) return "current";
  if (index > at) return "upcoming";
  return visited.has(step) ? "done" : "skipped";
};

/** The four steps across the top of the build half, the current one marked for screen readers. */
export const CreateProgress: React.FC<{
  current: CreateStage;
  visited: ReadonlySet<CreateStage>;
}> = ({ current, visited }) => (
  <nav className="ally-create-steps" aria-label={P.label} data-testid="create-progress">
    <ol>
      {CREATE_STAGES.map((step, index) => {
        const state = stepState(step, current, visited);
        return (
          <li
            key={step}
            className="ally-create-steps__step ds-type-body-compact"
            data-state={state}
            data-testid={`create-step-${step}`}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="ally-create-steps__mark ds-type-caption" aria-hidden="true">
              {state === "done" ? <Check size={14} /> : index + 1}
            </span>
            <span className="ally-create-steps__label">{P.steps[step]}</span>
            {(state === "done" || state === "skipped") && (
              <span className="ally-sr-only"> · {P.states[state]}</span>
            )}
          </li>
        );
      })}
    </ol>
  </nav>
);
