import React from "react";

import { Button as DsButton, type ButtonVariant as DsVariant } from "@ally-ui-mono/design-system";
import { ButtonProps, ButtonVariant } from "@components/types";

// The admin button's variants, in the design system's words. The old outlined "tertiary" is
// the library's "secondary"; the text and icon variants are quiet.
const NEW_VARIANT: Record<string, DsVariant> = {
  [ButtonVariant.PRIMARY]: "primary",
  [ButtonVariant.DESTRUCTIVE]: "danger",
  [ButtonVariant.SECONDARY]: "secondary",
  [ButtonVariant.TERTIARY]: "secondary",
  [ButtonVariant.ICON]: "ghost",
  [ButtonVariant.TEXT]: "link",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size, fullWidth, children, ...props }, ref) => {
    // The library owns spacing and look, so a caller's `className` is not applied.
    delete props.className;
    const button = (
      <DsButton
        ref={ref}
        variant={NEW_VARIANT[variant] ?? "secondary"}
        size={size === "sm" ? "sm" : "md"}
        {...props}
      >
        {children}
      </DsButton>
    );
    // The library button does not stretch; in a column the wrapper's default alignment does.
    return fullWidth ? <div className="flex w-full flex-col">{button}</div> : button;
  },
);
Button.displayName = "Button";
