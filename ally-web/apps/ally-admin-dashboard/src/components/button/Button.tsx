import React from "react";

import { Button as DsButton, type ButtonVariant as DsVariant } from "@ally-ui-mono/design-system";
import { ButtonProps, ButtonVariant } from "@components/types";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

import { getButtonStyles } from "./buttonStyles";

// The admin button's variants, in the new design system's words. The old outlined "tertiary" is
// the new "secondary"; the text and icon variants are quiet.
const NEW_VARIANT: Record<string, DsVariant> = {
  [ButtonVariant.PRIMARY]: "primary",
  [ButtonVariant.DESTRUCTIVE]: "danger",
  [ButtonVariant.SECONDARY]: "secondary",
  [ButtonVariant.TERTIARY]: "secondary",
  [ButtonVariant.ICON]: "ghost",
  [ButtonVariant.TEXT]: "link",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size, fullWidth, children, ...props }, ref) => {
    const v2 = useDesignSystemV2();
    // New design system (toggle `design_system_v2`): the library button. Layout classes of the old
    // button are dropped (the library owns spacing); a full-width button keeps the old one until
    // the library can stretch.
    if (v2 && !fullWidth) {
      return (
        <DsButton
          ref={ref}
          variant={NEW_VARIANT[variant] ?? "secondary"}
          size={size === "sm" ? "sm" : "md"}
          {...props}
        >
          {children}
        </DsButton>
      );
    }
    return (
      <button
        ref={ref}
        className={`${size === "sm" ? "h-8 py-1 px-3 text-sm" : "h-10 py-2 px-4 text-base"} flex items-center justify-center gap-2 whitespace-nowrap font-normal rounded-none
        transition-colors duration-150 ease-out
        focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500
        disabled:cursor-not-allowed disabled:opacity-50 ${getButtonStyles(variant)} ${fullWidth ? "w-full" : ""} ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  },
);
