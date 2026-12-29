import { Combobox } from "./Combobox";
import { Select, type SelectOption } from "./Select";

export type DropdownOption = SelectOption;

export interface DropdownProps {
  options: DropdownOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Associates the control with a Field label; defaults to the surrounding Field's id. */
  id?: string;
  "aria-label"?: string;
  /**
   * For lists too long to load whole: called as the reader types, and the options are shown as
   * given (the server has already narrowed them). Always a searchable list, whatever the length.
   * Include the chosen option in `options` so its label stays visible after the list narrows.
   */
  onQueryChange?: (query: string) => void;
}

/**
 * The one pick-one list. Under 8 options it is a Select (a styled listbox); from 8 up, or when the
 * list is searched on the server, it is a searchable Combobox. Screens use this rather than choosing
 * between the two, so a list that grows past 8 options changes control without anyone editing it.
 */
export function Dropdown({ options, onQueryChange, onValueChange, ...rest }: DropdownProps) {
  if (onQueryChange || options.length >= 8) {
    return (
      <Combobox
        {...rest}
        options={options.map(({ value, label }) => ({ value, label }))}
        onValueChange={onValueChange}
        onQueryChange={onQueryChange}
      />
    );
  }
  return <Select {...rest} options={options} onValueChange={onValueChange} />;
}
