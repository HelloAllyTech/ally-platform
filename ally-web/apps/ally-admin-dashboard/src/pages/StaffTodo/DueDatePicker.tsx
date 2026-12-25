import { FC } from "react";

import { DateField, Field } from "@ally-ui-mono/design-system";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";

interface DueDatePickerProps {
  id: string;
  label: string;
  clearLabel: string;
  /** "YYYY-MM-DD", or "" for no due date. */
  value: string;
  onChange: (isoDay: string) => void;
  /** Kept for callers; the design-system field has one size. */
  size?: "sm" | "md" | "lg";
}

/**
 * A task's due date, in the design system's date field rather than the browser's native date
 * input. Any day can be picked, past ones included (a task can be added late). The clear action sits
 * under the field rather than beside it: beside it, it overflows a phone-width panel.
 */
export const DueDatePicker: FC<DueDatePickerProps> = ({
  id,
  label,
  clearLabel,
  value,
  onChange,
}) => (
  <div className="flex flex-col items-start gap-1">
    <div className="w-full min-w-0">
      <Field id={id} label={label}>
        <DateField value={value} onValueChange={onChange} placeholder="dd/mm/yyyy" />
      </Field>
    </div>
    {value && (
      <Button
        type="button"
        variant={ButtonVariant.TEXT}
        size="sm"
        onClick={() => onChange("")}
        className="-ml-3"
      >
        {clearLabel}
      </Button>
    )}
  </div>
);
