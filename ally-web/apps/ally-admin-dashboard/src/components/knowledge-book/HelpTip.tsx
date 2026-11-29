import React from "react";

import { Tooltip } from "@ally-ui-mono/ui-shared";

/**
 * A help tooltip for a control whose effect isn't obvious from its label (the ally-web rule).
 * Carbon's tooltip opens on hover and on keyboard focus; the button carries its own name. The
 * mark is a plain "?" (as the home's section help), not the shared icon: that one is a font glyph
 * the assistant home does not load.
 */
export const HelpTip: React.FC<{ label: string; name: string }> = ({ label, name }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="ally-help ally-kb__help" aria-label={name}>
      ?
    </button>
  </Tooltip>
);
