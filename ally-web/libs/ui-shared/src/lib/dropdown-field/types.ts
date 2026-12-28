export interface DropdownFieldProps {
  disabled?: boolean;
  label?: string;
  value: string;
  valueClassName?: string;
  onChange: (value: string) => void;
  onHandleSearch?: (query: string) => void | undefined;
  options: string[];
  searchPlaceholder?: string;
  hideSearch?: boolean;
  /**
   * Render the option list in a portal, fixed to the trigger. Use it when the
   * field sits inside a scroll container or a clipping ancestor (the scribe
   * summary panel), where an inline list is cut off. The list goes on
   * `document.body`, or on the enclosing dialog when there is one, because a
   * modal dialog blocks everything outside itself. Not for a dialog positioned
   * with a CSS transform (the centred `Dialog`): that shifts fixed children.
   */
  portal?: boolean;
}

export interface DropdownProps {
  options: string[];
  handleChange: (value: string) => void;
  className?: string;
  style?: React.CSSProperties;
  optionsMaxHeight?: number;
  onHandleSearch?: (query: string) => void;
  searchPlaceholder?: string;
  onClose?: () => void;
  hideSearch?: boolean;
}
