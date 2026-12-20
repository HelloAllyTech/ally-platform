import React from "react";

import { Button as DsButton, type ButtonVariant } from "@ally-ui-mono/design-system";
import { Button as OldButton } from "@ally-ui-mono/ui-shared";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

type OldProps = React.ComponentProps<typeof OldButton>;

// The old button's kinds, in the new system's words. Every old "tertiary" was a quiet outlined
// button, which is what "secondary" is now.
const VARIANT: Record<string, ButtonVariant> = {
  primary: "primary",
  secondary: "secondary",
  tertiary: "secondary",
  ghost: "ghost",
  danger: "danger",
  "danger--primary": "danger",
  "danger--tertiary": "danger",
  "danger--ghost": "ghost",
};

/**
 * The Hub's button. Takes the old button's props, so a Hub file only changes its import; with the
 * `design_system_v2` toggle on it draws the design-system button instead. Layout classes and
 * icon props of the old button are dropped in the new look (the library owns spacing and icons).
 * Goes away when the toggle is promoted and the old button is deleted.
 */
export const Button: React.FC<OldProps> = props => {
  const v2 = useDesignSystemV2();
  if (!v2) return <OldButton {...props} />;
  const { kind, size, children, disabled, type, onClick, id, title, ...rest } =
    props as OldProps & { title?: string; id?: string };
  const aria = Object.fromEntries(
    Object.entries(rest).filter(([k]) => k.startsWith("aria-") || k.startsWith("data-")),
  );
  return (
    <DsButton
      variant={VARIANT[String(kind ?? "primary")] ?? "secondary"}
      size={size === "lg" || size === "md" ? "md" : "sm"}
      disabled={disabled}
      type={type as "button" | "submit" | "reset" | undefined}
      onClick={onClick as React.MouseEventHandler<HTMLButtonElement> | undefined}
      id={id}
      title={title}
      {...aria}
    >
      {children}
    </DsButton>
  );
};
