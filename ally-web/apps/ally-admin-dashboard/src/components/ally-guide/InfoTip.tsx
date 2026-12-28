import React from "react";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";

interface InfoTipProps {
  /** One or two sentences, written for the person using the control. */
  label: string;
  /** Accessible name for the trigger; defaults to a generic "More information". */
  ariaLabel?: string;
}

/**
 * The admin tooltip convention (ally-web/CLAUDE.md): a small icon beside jargon, a hidden side
 * effect or a cross-field dependency, rather than leaving the Ally team to learn by trial.
 */
export const InfoTip: React.FC<InfoTipProps> = ({ label, ariaLabel = "More information" }) => (
  <TooltipProvider>
    <Tooltip label={label}>
      <Button variant="ghost" size="xs" iconOnly aria-label={ariaLabel} icon={<TooltipIcon />} />
    </Tooltip>
  </TooltipProvider>
);
