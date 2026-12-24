import React from "react";

import { Dropdown as CarbonDropdown } from "@components/design-system-v2/adapters/Controls";

export interface RoadmapDropdownOption {
  value: string;
  label: string;
}

/** On a phone the closed field is 44px tall: its box grows with it, or the text sits on the line. */
const PHONE_FIELD =
  "max-md:[&_.cds--list-box]:!h-11 max-md:[&_.cds--list-box]:!max-h-11 max-md:[&.cds--list-box]:!h-11 max-md:[&.cds--list-box]:!max-h-11";

interface RoadmapDropdownProps {
  id: string;
  /** The visible field label (or the accessible name when `hideLabel`). */
  labelText: React.ReactNode;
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
 * Carbon's `Select` renders a real <select>, so it opens the OS menu — grey Chrome list on one
 * machine, a native sheet on another — in the system sans, not the product's serif. Carbon's
 * `Dropdown` is its own listbox, which inherits the app's IBM Plex Serif. This wraps it with a
 * plain string-valued API so call sites keep the shape they had with `Select` instead of
 * handling Carbon's object-driven `selectedItem` and null selections each time.
 */
export const RoadmapDropdown: React.FC<RoadmapDropdownProps> = ({
  id,
  labelText,
  hideLabel,
  placeholder,
  options,
  value,
  onChange,
  size,
  disabled,
  className,
  autoAlign,
}) => {
  const selected = options.find(option => option.value === value) ?? null;
  return (
    <CarbonDropdown
      id={id}
      titleText={labelText}
      hideLabel={hideLabel}
      label={placeholder ?? labelText}
      aria-label={typeof labelText === "string" ? labelText : undefined}
      items={options}
      itemToString={(item: RoadmapDropdownOption | null) => item?.label ?? ""}
      selectedItem={selected}
      size={size}
      disabled={disabled}
      className={[className, PHONE_FIELD].filter(Boolean).join(" ")}
      autoAlign={autoAlign}
      onChange={({ selectedItem }: { selectedItem: RoadmapDropdownOption | null }) => {
        if (selectedItem) onChange(selectedItem.value);
      }}
    />
  );
};
