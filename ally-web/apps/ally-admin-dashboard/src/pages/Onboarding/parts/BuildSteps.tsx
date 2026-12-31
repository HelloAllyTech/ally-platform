import React from "react";

import { StepList } from "@ally-ui-mono/design-system";

/** Build steps (DESIGN.md §4): waiting circle → spinner → tick, from the library's StepList. */
export const BuildSteps: React.FC<{ steps: string[]; done: number }> = ({ steps, done }) => (
  <StepList steps={steps} current={done} />
);
