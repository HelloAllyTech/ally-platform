import { FC } from "react";

import { Combobox } from "@ally-ui-mono/design-system";

import { DropdownProps } from "./types";

const Dropdown: FC<DropdownProps> = ({
  value,
  options,
  onChange,
  minWidth = 200,
  placeholder,
  readOnly = false,
}) => {
  return (
    <div style={{ minWidth }}>
      <Combobox
        id="dropdown-combobox"
        options={options.map(o => ({ value: String(o.value), label: o.label }))}
        value={value}
        onValueChange={onChange}
        placeholder={placeholder}
        disabled={readOnly}
      />
    </div>
  );
};

export default Dropdown;
