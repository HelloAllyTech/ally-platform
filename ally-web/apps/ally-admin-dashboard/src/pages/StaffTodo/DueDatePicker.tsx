import { FC, useState } from "react";

import { DatePicker, DatePickerInput } from "@ally-ui-mono/ui-shared";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";

import { toIsoDay } from "./todoListView";

const fromIsoDay = (iso: string): Date | undefined => {
  const [year, month, day] = iso.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : undefined;
};

interface DueDatePickerProps {
  id: string;
  label: string;
  clearLabel: string;
  /** "YYYY-MM-DD", or "" for no due date. */
  value: string;
  onChange: (isoDay: string) => void;
  size?: "sm" | "md" | "lg";
}

/**
 * A task's due date, in the design language's date picker rather than the browser's native date
 * input. Any day can be picked, past ones included (a task can be added late). Clearing remounts
 * the picker, since its calendar doesn't empty itself when its value does. The clear action sits
 * under the field rather than beside it: beside it, it overflows a phone-width panel.
 */
export const DueDatePicker: FC<DueDatePickerProps> = ({
  id,
  label,
  clearLabel,
  value,
  onChange,
  size = "md",
}) => {
  const [generation, setGeneration] = useState(0);
  const selected = fromIsoDay(value);
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="w-full min-w-0">
        <DatePicker
          key={generation}
          datePickerType="single"
          dateFormat="d/m/Y"
          value={selected ? [selected] : []}
          onChange={(dates: Date[]) => onChange(dates[0] ? toIsoDay(dates[0]) : "")}
        >
          <DatePickerInput id={id} labelText={label} placeholder="dd/mm/yyyy" size={size} />
        </DatePicker>
      </div>
      {value && (
        <Button
          type="button"
          variant={ButtonVariant.TEXT}
          size="sm"
          onClick={() => {
            onChange("");
            setGeneration(g => g + 1);
          }}
          className="-ml-3"
        >
          {clearLabel}
        </Button>
      )}
    </div>
  );
};
