import { cloneElement, FC, ReactElement, useId } from "react";

import { Info } from "lucide-react";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";

type Align = "top" | "bottom" | "left" | "right";

/** An ⓘ that explains a non-obvious control, per the app's tooltip convention. */
export const HelpTip: FC<{ label: string; ariaLabel: string; align?: Align }> = ({
  label,
  ariaLabel,
}) => (
  <TooltipProvider>
    <Tooltip label={label}>
      <Button
        variant="ghost"
        size="xs"
        iconOnly
        aria-label={ariaLabel}
        icon={<Info aria-hidden="true" className="h-4 w-4" />}
      />
    </Tooltip>
  </TooltipProvider>
);

/**
 * Explains a control (e.g. why it's disabled) without renaming it: the legacy system's
 * `label` would make the tooltip text the button's accessible name, so this
 * uses `description`, which becomes its aria-describedby instead.
 */
export const WithTooltip: FC<{ label: string | null; children: ReactElement; align?: Align }> = ({
  label,
  children,
}) => {
  const descriptionId = useId();
  return label ? (
    <TooltipProvider>
      <Tooltip label={label}>
        <span className="inline-flex">
          {cloneElement(children, { "aria-describedby": descriptionId })}
          <span id={descriptionId} className="sr-only">
            {label}
          </span>
        </span>
      </Tooltip>
    </TooltipProvider>
  ) : (
    <>{children}</>
  );
};
