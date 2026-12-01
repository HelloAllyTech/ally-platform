import React from "react";

import { en } from "@constants";

interface StepStripProps {
  /** Which step the handbook is at: 1 adding, 2 being read, 3 ready to update. */
  current: 1 | 2 | 3;
  /** One line, once the flow has been seen. */
  compact?: boolean;
}

/**
 * "How this works": ① Add documents ② We read them ③ Update the handbook. Step ③ does not exist in
 * this release, so it says "Coming next" rather than looking like something to click.
 */
export const StepStrip: React.FC<StepStripProps> = ({ current, compact = false }) => {
  const copy = en.handbook.steps;
  const steps = [
    { n: 1, title: copy.one, body: copy.oneBody },
    { n: 2, title: copy.two, body: copy.twoBody },
    { n: 3, title: copy.three, body: copy.threeBody, note: copy.comingNext },
  ] as const;

  return (
    <section aria-label={copy.heading} data-testid="handbook-steps">
      {!compact && <h2 className="mb-3 text-base text-typography-900">{copy.heading}</h2>}
      <ol className={`grid gap-3 ${compact ? "sm:grid-cols-3" : "md:grid-cols-3"}`}>
        {steps.map(step => {
          const isCurrent = step.n === current;
          return (
            <li
              key={step.n}
              aria-current={isCurrent ? "step" : undefined}
              data-current={isCurrent ? "true" : "false"}
              className={`flex gap-3 border p-3 ${
                isCurrent ? "border-neutral-900 bg-white" : "border-neutral-200 bg-neutral-50"
              }`}
            >
              <span
                aria-hidden
                className="flex h-6 w-6 shrink-0 items-center justify-center border border-neutral-700 text-sm text-typography-900"
              >
                {step.n}
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-sm text-typography-900">
                  {step.title}
                  {"note" in step && (
                    <span className="ml-2 text-xs text-typography-600">{step.note}</span>
                  )}
                </span>
                {!compact && <span className="text-xs text-typography-700">{step.body}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
