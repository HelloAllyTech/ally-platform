import React from "react";

import { Field, Select } from "@ally-ui-mono/design-system";

export interface RoadmapDropdownOption {
  value: string;
  label: string;
}

interface RoadmapDropdownProps {
  id: string;
  /** The visible field label (or the accessible name when `hideLabel`). */
  labelText: string;
  hideLabel?: boolean;
  /** Shown in the closed field while nothing is picked; defaults to the label. */
  placeholder?: string;
  options: RoadmapDropdownOption[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  className?: string;
  /**
   * Position the open menu as fixed (flipping up near the bottom of the screen), so a parent with
   * `overflow: hidden` — a Queue card — doesn't clip it.
   */
  autoAlign?: boolean;
}

/**
 * The Roadmap's one dropdown.
 *
 * The design-system select behind a plain string-valued API, so call sites keep one shape:
 * a label (visible, or the accessible name when `hideLabel`), options, a value and `onChange`.
 * `size` and `autoAlign` are accepted for older call sites; the library select sets both itself.
 */
export const RoadmapDropdown: React.FC<RoadmapDropdownProps> = ({
  id,
  labelText,
  hideLabel,
  placeholder,
  options,
  value,
  onChange,
  disabled,
  className,
}) => {
  const hasSelection = options.some(option => option.value === value);
  const select = (
    <Select
      id={hideLabel ? id : undefined}
      aria-label={hideLabel ? labelText : undefined}
      placeholder={placeholder ?? labelText}
      options={options}
      value={hasSelection ? value : ""}
      disabled={disabled}
      onValueChange={onChange}
    />
  );
  const field = hideLabel ? (
    select
  ) : (
    <Field id={id} label={labelText}>
      {select}
    </Field>
  );
  return className ? <div className={className}>{field}</div> : field;
};
