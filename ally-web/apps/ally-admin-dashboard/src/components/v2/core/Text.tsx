import React from "react";

import { Orb } from "./Orb";

/** The builder speaking on a screen (DESIGN.md §4): the orb and its line. Streams with a caret. */
export const AssistantLine: React.FC<{
  children: React.ReactNode;
  streaming?: boolean;
  working?: boolean;
}> = ({ children, streaming = false, working = false }) => (
  <div className="ally-assistant-line" aria-live="polite">
    <Orb size={24} working={working || streaming} />
    <p style={{ margin: 0 }}>
      {children}
      {streaming && <span className="ally-caret" aria-hidden="true" />}
    </p>
  </div>
);
