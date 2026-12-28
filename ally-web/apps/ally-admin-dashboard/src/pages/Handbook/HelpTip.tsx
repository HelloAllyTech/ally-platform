import React from "react";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";

/**
 * The admin's help tooltip (ally-web CLAUDE.md "Add tooltips for non-obvious controls"): an
 * information icon that explains a control's hidden behaviour in a sentence or two.
 */
export const HelpTip: React.FC<{ text: string; name: string; align?: "top" | "bottom" }> = ({
  text,
  name,
}) => (
  <TooltipProvider>
    <Tooltip label={text}>
      <DsButton
        variant="ghost"
        size="sm"
        iconOnly
        icon={<TooltipIcon />}
        aria-label={name}
        data-testid="handbook-help"
      />
    </Tooltip>
  </TooltipProvider>
);
