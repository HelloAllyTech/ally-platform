import { FC } from "react";

import { DateField, Field } from "@ally-ui-mono/design-system";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a Date, in the viewer's own timezone (never UTC, which can be yesterday). */
export const toIsoDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

interface LogDatePickerProps {
  id: string;
  label: string;
  /** "YYYY-MM-DD". */
  value: string;
  onChange: (isoDay: string) => void;
  /** Kept so callers need not change; the design system's field has one size. */
  size?: "sm" | "md" | "lg";
}

/**
 * The day a conversation happened, in the design language's date picker rather than the
 * browser's native date input. Can't be in the future: you log what already happened.
 */
export const LogDatePicker: FC<LogDatePickerProps> = ({ id, label, value, onChange }) => (
  <Field id={id} label={label}>
    <DateField
      value={value}
      max={toIsoDay(new Date())}
      placeholder="dd/mm/yyyy"
      onValueChange={isoDay => {
        if (isoDay) onChange(isoDay);
      }}
    />
  </Field>
);
