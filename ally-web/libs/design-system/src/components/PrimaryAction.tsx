import { forwardRef } from "react";

import { Button, type ButtonProps } from "./Button";

export interface PrimaryActionProps extends Omit<ButtonProps, "variant"> {
  /** The reminder beside the button, e.g. "press Enter ↵". Hidden on phones and touch screens. */
  enterHint?: string;
}

/**
 * A screen's one main action, with a "press Enter ↵" reminder beside it on desktop. The hint is only
 * a reminder: bind Enter itself with `useEnterToSubmit` or a form.
 */
export const PrimaryAction = forwardRef<HTMLButtonElement, PrimaryActionProps>(
  ({ enterHint, children, ...props }, ref) => (
    <span className="inline-flex flex-wrap items-center gap-ds-3">
      <Button ref={ref} variant="primary" {...props}>
        {children}
      </Button>
      {enterHint && !props.disabled && (
        <span
          aria-hidden
          className="ds-type-caption text-ds-muted max-sm:hidden [@media(pointer:coarse)]:hidden"
        >
          {enterHint}
        </span>
      )}
    </span>
  ),
);
PrimaryAction.displayName = "PrimaryAction";
