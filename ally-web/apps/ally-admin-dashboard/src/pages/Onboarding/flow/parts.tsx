import React, { useEffect, useRef } from "react";

import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { FLOW_COPY } from "./copy";

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/**
 * UX3 Part 2: every screen's one row of actions: Back (always, after the first), Skip where the
 * step isn't required, and one main action that Enter also presses (bound to the screen, never
 * while typing in a box with several lines or on another button).
 */
export const Actions: React.FC<{
  onBack?: () => void;
  skip?: string;
  onSkip?: () => void;
  primary?: string;
  onPrimary?: () => void;
  disabled?: boolean;
  busy?: boolean;
  testId?: string;
}> = ({ onBack, skip, onSkip, primary, onPrimary, disabled, busy, testId }) => {
  const press = useRef(onPrimary);
  press.current = onPrimary;
  const blocked = Boolean(disabled || busy);
  useEffect(() => {
    if (!primary) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      // A box that handles Enter itself (adding an email) keeps it.
      if (target?.closest("textarea, button, a, [role='button'], [data-enter='own']")) return;
      if (blocked) return;
      event.preventDefault();
      press.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [primary, blocked]);

  return (
    <div className="ally-flow__actions" data-testid={testId ?? "flow-actions"}>
      {onBack && (
        <Button variant={ButtonVariant.SECONDARY} type="button" onClick={onBack}>
          {FLOW_COPY.back}
        </Button>
      )}
      <span className="ally-flow__spacer" />
      {skip && onSkip && (
        <Button variant={ButtonVariant.TEXT} type="button" onClick={onSkip}>
          {skip}
        </Button>
      )}
      {primary && (
        <>
          <Button
            variant={ButtonVariant.PRIMARY}
            type="button"
            disabled={blocked}
            onClick={() => onPrimary?.()}
            data-testid="flow-primary"
          >
            {primary}
          </Button>
          <span className="ally-flow__enter" aria-hidden="true">
            {FLOW_COPY.enter}
          </span>
        </>
      )}
    </div>
  );
};
