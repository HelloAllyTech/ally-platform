import React from "react";

import { RadioGroup } from "@ally-ui-mono/design-system";

/** A radio group with its label in sight: the library's own is for screen readers alone. */
export const PickOne: React.FC<{
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
}> = props => (
  <div className="flex flex-col gap-2">
    <span aria-hidden className="text-sm font-semibold text-typography-900">
      {props.label}
    </span>
    <RadioGroup {...props} />
  </div>
);
