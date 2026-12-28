import { FC, ReactNode, useMemo } from "react";

import { Combobox, Field, Select } from "@ally-ui-mono/design-system";

export interface Choice {
  value: string;
  label: string;
}

interface ChoiceDropdownProps {
  id: string;
  /** Shown above the field. */
  label: string;
  /** Sits right after the label, e.g. a help tooltip. */
  labelAddon?: ReactNode;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * A pick-one list in the design language's own dropdown (a styled, keyboard-navigable listbox; a searchable one from eight choices up),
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
  disabled,
}) => {
  const selected = useMemo(() => choices.find(c => c.value === value) ?? null, [choices, value]);
  const options = useMemo(() => choices.map(c => ({ value: c.value, label: c.label })), [choices]);
  const current = selected ? selected.value : "";
  const control =
    choices.length >= 8 ? (
      <Combobox
        id={id}
        aria-label={label}
        disabled={disabled}
        options={options}
        value={current}
        onValueChange={onChange}
      />
    ) : (
      <Select
        id={id}
        aria-label={label}
        disabled={disabled}
        options={options}
        value={current}
        onValueChange={onChange}
      />
    );
  if (labelAddon) {
    return (
      <div className="flex flex-col gap-ds-1">
        <span className="inline-flex items-center gap-ds-1">
          <label htmlFor={id} className="ds-type-label text-ds-ink">
            {label}
          </label>
          {labelAddon}
        </span>
        {control}
      </div>
    );
  }
  return (
    <Field id={id} label={label}>
      {control}
    </Field>
  );
};
