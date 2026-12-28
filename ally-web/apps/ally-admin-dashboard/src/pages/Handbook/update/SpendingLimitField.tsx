import React from "react";

import { NumberField } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { CAP_MAX_USD, CAP_MIN_USD } from "../handbookRun";
import { HelpTip } from "../HelpTip";

interface SpendingLimitFieldProps {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  /** Shown under the field when the value can't be used. */
  problem: string | null;
  /** A note under a usable value (e.g. "below the estimate"). */
  helper?: string;
}

/**
 * The Spending limit (PLAN §11: never "cap" or "budget"), in US dollars, with the tooltip that says
 * what happens when it's reached: a clean stop between chapters, nothing published, work kept.
 */
export const SpendingLimitField: React.FC<SpendingLimitFieldProps> = ({
  id,
  label,
  value,
  onChange,
  problem,
  helper,
}) => (
  <div className="flex max-w-[20rem] flex-col gap-1" data-testid="handbook-spending-limit">
    <span className="flex items-center gap-1 text-xs text-typography-600">
      {label}
      <HelpTip text={en.handbook.limit.tip} name={label} />
    </span>
    <NumberField
      id={id}
      aria-label={label}
      min={CAP_MIN_USD}
      max={CAP_MAX_USD}
      step={1}
      decrementLabel={`Decrease ${label}`}
      incrementLabel={`Increase ${label}`}
      value={value}
      onValueChange={onChange}
    />
    {problem ? (
      <p role="alert" className="text-xs text-ds-danger">
        {problem}
      </p>
    ) : (
      helper && <p className="text-xs text-ds-muted">{helper}</p>
    )}
  </div>
);
