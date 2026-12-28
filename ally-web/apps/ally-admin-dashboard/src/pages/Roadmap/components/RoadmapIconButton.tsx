import React from "react";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";

/**
 * The Roadmap's icon-only button: a ghost icon button that tells everyone what it does on hover
 * and focus (the label is also its accessible name). `large` is the 48px touch size.
 */
export const RoadmapIconButton: React.FC<{
  label: string;
  onClick?: () => void;
  large?: boolean;
  expanded?: boolean;
  children: React.ReactNode;
}> = ({ label, onClick, large = false, expanded, children }) => (
  <TooltipProvider>
    <Tooltip label={label}>
      <Button
        variant="ghost"
        size={large ? "lg" : "sm"}
        iconOnly
        icon={children}
        aria-label={label}
        onClick={onClick}
        aria-expanded={expanded}
      />
    </Tooltip>
  </TooltipProvider>
);
