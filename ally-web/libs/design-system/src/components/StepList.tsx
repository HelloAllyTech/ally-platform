import { Check } from "lucide-react";

import { cx } from "../lib/cx";

export type StepState = "done" | "active" | "waiting";

/** A round badge with a check: something finished. `size` "lg" is the 40px one for a headline. */
export function StepTick({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      data-ds="step-tick"
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-ds-accent text-ds-on-accent",
        size === "lg" ? "h-10 w-10" : "h-6 w-6",
      )}
    >
      <Check className={size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5"} />
    </span>
  );
}

/**
 * Work happening in order: each row waits (an empty ring), then spins, then ticks. `states` is the
 * index of the row in progress; earlier rows read as done. It is announced politely as it moves.
 */
export function StepList({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol aria-live="polite" data-ds="step-list" className="m-0 flex list-none flex-col gap-ds-3 p-0">
      {steps.map((label, i) => {
        const state: StepState = i < current ? "done" : i === current ? "active" : "waiting";
        return (
          <li
            key={label}
            data-state={state}
            className={cx(
              "ds-type-body flex items-center gap-ds-3",
              state === "waiting" ? "text-ds-muted" : "text-ds-ink",
            )}
          >
            {state === "done" ? (
              <StepTick />
            ) : (
              <span
                aria-hidden
                className={cx(
                  "inline-block h-6 w-6 shrink-0 rounded-full border-2",
                  state === "active"
                    ? "animate-spin border-ds-line border-t-ds-accent"
                    : "border-ds-line",
                )}
              />
            )}
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
