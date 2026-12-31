import React from "react";

/** Build steps (DESIGN.md §4): waiting circle → spinner → popped tick. */
export const BuildSteps: React.FC<{ steps: string[]; done: number }> = ({ steps, done }) => (
  <ol className="ally-build" aria-live="polite">
    {steps.map((label, i) => {
      const state = i < done ? "done" : i === done ? "active" : "waiting";
      return (
        <li key={label} data-state={state} className="ds-type-body">
          {state === "done" ? (
            <span className="ally-tick ally-pop" aria-hidden="true">
              ✓
            </span>
          ) : state === "active" ? (
            <span className="ally-spinner" aria-hidden="true" />
          ) : (
            <span className="ally-wait" aria-hidden="true" />
          )}
          <span>{label}</span>
        </li>
      );
    })}
  </ol>
);
