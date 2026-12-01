import React from "react";

import { ProgressBar } from "@ally-ui-mono/ui-shared";
import type { HandbookRun } from "@api";
import { en } from "@constants";

import { phaseLabel, phasesFor, usd } from "../handbookRun";

/**
 * A running update in plain phases (PLAN §10.4): Sorting new material → Updating chapters (12 of
 * 22) → Checking quality → Publishing. Each phase reads as done, now, or still to come; the writing
 * phase carries a bar and the count; money spent sits under it against the limit.
 */
export const RunProgress: React.FC<{ run: HandbookRun }> = ({ run }) => {
  const copy = en.handbook.progress;
  const phases = phasesFor(run.kind);
  const current = run.phase ? phases.indexOf(run.phase) : -1;
  const writing = run.progress && run.progress.total > 0 ? run.progress : null;

  return (
    <div className="flex w-full max-w-[40rem] flex-col gap-4" data-testid="handbook-run-progress">
      <ol className="flex flex-col gap-2" aria-label={copy.label}>
        {phases.map((phase, i) => {
          const state =
            current < 0 ? "todo" : i < current ? "done" : i === current ? "now" : "todo";
          const label = phaseLabel(phase, run.kind);
          return (
            <li
              key={phase}
              className="flex items-center gap-3 text-sm"
              data-phase={phase}
              data-state={state}
              aria-current={state === "now" ? "step" : undefined}
            >
              <span
                aria-hidden
                className={`flex h-5 w-5 shrink-0 items-center justify-center border text-xs ${
                  state === "done"
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : state === "now"
                      ? "border-neutral-900 text-typography-900"
                      : "border-neutral-300 text-typography-500"
                }`}
              >
                {state === "done" ? "✓" : i + 1}
              </span>
              <span className={state === "todo" ? "text-typography-600" : "text-typography-900"}>
                {label}
                {phase === "writing" && writing && state !== "todo"
                  ? ` (${copy.count(writing.done, writing.total)})`
                  : ""}
              </span>
              {state !== "todo" && (
                <span className="sr-only">{state === "done" ? copy.done : copy.now}</span>
              )}
            </li>
          );
        })}
      </ol>
      {current < 0 && <p className="text-sm text-typography-700">{copy.starting}</p>}
      {run.phase === "writing" && writing && (
        <ProgressBar
          label={`${phaseLabel("writing", run.kind)} ${copy.count(writing.done, writing.total)}`}
          hideLabel
          value={writing.done}
          max={writing.total}
          size="small"
        />
      )}
      <p className="text-xs text-typography-700" data-testid="handbook-run-spent">
        {copy.spent(usd(run.spentUsd), run.capUsd === null ? null : usd(run.capUsd))}
      </p>
    </div>
  );
};
