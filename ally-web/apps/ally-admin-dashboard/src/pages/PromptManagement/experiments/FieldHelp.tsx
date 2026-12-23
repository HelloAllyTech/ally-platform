import React from "react";

import { TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";

/** The house help-tooltip pattern, for a label whose control isn't self-explanatory. */
export const FieldHelp: React.FC<{ text: string }> = ({ text }) => (
  <Tooltip label={text} align="top">
    <button type="button" className="cursor-pointer inline-flex items-center" aria-label={text}>
      <TooltipIcon />
    </button>
  </Tooltip>
);
