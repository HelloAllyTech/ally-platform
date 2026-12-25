import { FC, ReactElement } from "react";

import { Info } from "lucide-react";

import { Button } from "@ally-ui-mono/design-system";
import { Tooltip } from "@src/design-system-v2/adapters/Controls";

type Align = "top" | "bottom" | "left" | "right";

/** An ⓘ that explains a non-obvious control, per the app's tooltip convention. */
export const HelpTip: FC<{ label: string; ariaLabel: string; align?: Align }> = ({
  label,
  ariaLabel,
  align = "bottom",
}) => (
  <Tooltip label={label} align={align}>
    <Button
      variant="ghost"
      size="xs"
      iconOnly
      aria-label={ariaLabel}
      icon={<Info aria-hidden="true" className="h-4 w-4" />}
    />
  </Tooltip>
);

/**
 * Explains a control (e.g. why it's disabled) without renaming it: Carbon's
 * `label` would make the tooltip text the button's accessible name, so this
 * uses `description`, which becomes its aria-describedby instead.
 */
export const WithTooltip: FC<{ label: string | null; children: ReactElement; align?: Align }> = ({
  label,
  children,
  align = "top",
}) =>
  label ? (
    <Tooltip description={label} align={align}>
      {children}
    </Tooltip>
  ) : (
    <>{children}</>
  );
