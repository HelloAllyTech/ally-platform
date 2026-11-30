import { FC } from "react";

import { DatePicker, DatePickerInput } from "@ally-ui-mono/ui-shared";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a Date, in the viewer's own timezone (never UTC, which can be yesterday). */
export const toIsoDay = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const fromIsoDay = (iso: string): Date | undefined => {
  const [year, month, day] = iso.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : undefined;
};

interface LogDatePickerProps {
  id: string;
  label: string;
  /** "YYYY-MM-DD". */
  value: string;
  onChange: (isoDay: string) => void;
  size?: "sm" | "md" | "lg";
}

/**
 * The day a conversation happened, in the design language's date picker rather than the
 * browser's native date input. Can't be in the future: you log what already happened.
 */
export const LogDatePicker: FC<LogDatePickerProps> = ({
  id,
  label,
  value,
  onChange,
  size = "md",
}) => {
  const selected = fromIsoDay(value);
  return (
    <DatePicker
      datePickerType="single"
      dateFormat="d/m/Y"
      maxDate={new Date()}
      value={selected ? [selected] : []}
      onChange={(dates: Date[]) => {
        if (dates[0]) onChange(toIsoDay(dates[0]));
      }}
    >
      <DatePickerInput id={id} labelText={label} placeholder="dd/mm/yyyy" size={size} />
    </DatePicker>
  );
};
