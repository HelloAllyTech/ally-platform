import type { ReactNode } from "react";

import { Combobox } from "./Combobox";
import { Select, type SelectOption } from "./Select";

export interface DropdownOption extends SelectOption {
  /** A control at the end of the row (e.g. audition a voice). Makes the list a searchable one. */
  trailing?: ReactNode;
}

export interface DropdownProps {
  options: DropdownOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Associates the control with a Field label; defaults to the surrounding Field's id. */
  id?: string;
  "aria-label"?: string;
  /** Ties the control to its hint or error text; defaults to the surrounding Field's. */
  "aria-describedby"?: string;
  /** Marks the control as holding an invalid value; defaults to the surrounding Field's error state. */
  "aria-invalid"?: boolean;
  /**
   * For lists too long to load whole: called as the reader types, and the options are shown as
   * given (the server has already narrowed them). Always a searchable list, whatever the length.
   * Include the chosen option in `options` so its label stays visible after the list narrows.
   */
  onQueryChange?: (query: string) => void;
  /**
   * Lets the reader clear the choice: adds a first option with this label whose value is `""`
   * (so `onValueChange("")` means "none").
   */
  clearLabel?: string;
  /** Shown in the open list when there are no options. Defaults to "No options". */
  emptyText?: string;
  /** The options are still being fetched: the open list says so instead of looking empty. */
  loading?: boolean;
  /** Shown while `loading`. Defaults to "Loading…". */
  loadingText?: string;
}

/**
 * The one pick-one list. Under 8 options it is a Select (a styled listbox); from 8 up, or when the
 * list is searched on the server or a row carries a `trailing` control, it is a searchable Combobox. Screens use this rather than choosing
 * between the two, so a list that grows past 8 options changes control without anyone editing it.
 */
export function Dropdown({
  options: given,
  onQueryChange,
  onValueChange,
  clearLabel,
  ...rest
}: DropdownProps) {
  const options = clearLabel === undefined ? given : [{ value: "", label: clearLabel }, ...given];
  if (onQueryChange || options.length >= 8 || options.some(o => o.trailing)) {
    return (
      <Combobox
        {...rest}
        options={options.map(({ value, label, trailing }) => ({ value, label, trailing }))}
        onValueChange={onValueChange}
        onQueryChange={onQueryChange}
      />
    );
  }
  return (
    <Select
      {...rest}
      options={options.map(({ value, label, disabled }) => ({ value, label, disabled }))}
      onValueChange={onValueChange}
    />
  );
}
