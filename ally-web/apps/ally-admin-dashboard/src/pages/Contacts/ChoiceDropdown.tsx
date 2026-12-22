import { FC, ReactNode, useMemo } from "react";

import { Dropdown } from "@components/design-system-v2/adapters/Controls";

export interface Choice {
  value: string;
  label: string;
}

interface ChoiceDropdownProps {
  id: string;
  /** Shown above the field, in Carbon's own label style. */
  label: string;
  /** Sits right after the label, e.g. a help tooltip. */
  labelAddon?: ReactNode;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}

/**
 * A pick-one list in the design language's own dropdown (a styled, keyboard-navigable listbox),
 * never the browser's native `<select>`, whose open menu can't be styled and looks different on
 * every platform. Values are strings; the dropdown itself deals in whole choice objects.
 */
export const ChoiceDropdown: FC<ChoiceDropdownProps> = ({
  id,
  label,
  labelAddon,
  choices,
  value,
  onChange,
  size = "md",
  disabled,
}) => {
  const selected = useMemo(() => choices.find(c => c.value === value) ?? null, [choices, value]);
  return (
    <Dropdown
      id={id}
      titleText={
        labelAddon ? (
          <span className="inline-flex items-center gap-1">
            {label}
            {labelAddon}
          </span>
        ) : (
          label
        )
      }
      label={label}
      size={size}
      disabled={disabled}
      items={choices}
      selectedItem={selected}
      itemToString={(item: Choice | null) => item?.label ?? ""}
      onChange={({ selectedItem }: { selectedItem: Choice | null }) => {
        if (selectedItem) onChange(selectedItem.value);
      }}
    />
  );
};
