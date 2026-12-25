import React from "react";

import { InfoTip } from "@components/ally-guide/InfoTip";

/** The house help-tooltip pattern, for a label whose control isn't self-explanatory. */
export const FieldHelp: React.FC<{ text: string }> = ({ text }) => (
  <InfoTip label={text} ariaLabel={text} />
);
