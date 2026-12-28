import React from "react";

import { RowButton } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { BuilderDecisionOption } from "@types";

export interface DecisionOptionsProps {
  /** Already in the order to show them (`orderOptions`: the recommendation first). */
  options: BuilderDecisionOption[];
  picked: string[];
  isMulti: boolean;
  disabled: boolean;
  onChoose: (option: BuilderDecisionOption) => void;
  /**
   * The feed's keyboard hints: the digit that picks each option and "press Enter" on the
   * recommendation. Off where the keyboard does not answer (the PM agent's idea card).
   */
  keyboard?: boolean;
}

/**
 * A Builder question's options, one button each: the label, the trade-off line, the
 * recommendation badge and, on an option hard to take back, what a click does. The decision
 * feed and the PM agent's idea card both draw Builder's options with this, so a question reads
 * the same wherever it is answered.
 */
export const DecisionOptions: React.FC<DecisionOptionsProps> = ({
  options,
  picked,
  isMulti,
  disabled,
  onChoose,
  keyboard = true,
}) => {
  const strings = en.builder.decisions;
  if (options.length === 0) return null;
  return (
    <ol className="flex flex-col gap-2" aria-label="Options">
      {options.map((option, index) => {
        const isPicked = picked.includes(option.id);
        return (
          <li key={option.id}>
            <div
              className={[
                "rounded-ds-control border",
                isPicked
                  ? "border-ds-accent bg-ds-accent-soft"
                  : option.recommended
                    ? "border-ds-accent"
                    : "border-ds-line-strong",
              ].join(" ")}
            >
              <RowButton disabled={disabled} selected={isPicked} onClick={() => onChoose(option)}>
                {/* The key that picks it, as a badge: the shortcut is taught where it is used. */}
                {keyboard && (
                  <kbd className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded border border-ds-line-strong bg-ds-surface px-1 font-mono text-xs text-ds-ink">
                    {index + 1}
                  </kbd>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ds-ink">{option.label}</span>
                    {option.recommended && (
                      <span className="rounded-full bg-ds-accent-soft px-2 py-0.5 text-xs font-medium text-ds-accent">
                        {strings.card.recommended}
                        {keyboard &&
                          !isMulti &&
                          ` · ${option.confirm ? strings.card.pressEnterTwice : strings.card.pressEnter}`}
                      </span>
                    )}
                  </span>
                  {option.description && (
                    <span className="mt-0.5 block text-xs text-ds-muted">{option.description}</span>
                  )}
                  {keyboard && !isMulti && option.confirm && (
                    <span className="mt-0.5 block text-xs font-medium text-ds-ink">
                      {isPicked ? strings.card.confirmPicked : strings.card.hardToUndo}
                    </span>
                  )}
                </span>
              </RowButton>
            </div>
          </li>
        );
      })}
    </ol>
  );
};
