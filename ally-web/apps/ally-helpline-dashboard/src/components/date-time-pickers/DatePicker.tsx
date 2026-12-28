import { FC } from "react";

import dayjs from "dayjs";

import { DateField } from "@ally-ui-mono/design-system";

import { DatePickerProps } from "./types";

const ISO = "YYYY-MM-DD";

const DatePicker: FC<DatePickerProps> = ({ value, onChange, disableFuture, maxDate }) => {
  const resolvedMax = maxDate ?? (disableFuture ? dayjs() : undefined);

  return (
    <DateField
      value={value ? value.format(ISO) : ""}
      max={resolvedMax ? resolvedMax.format(ISO) : undefined}
      placeholder="dd/mm/yyyy"
      aria-label="Date"
      onValueChange={v => onChange(v ? dayjs(v, ISO) : null)}
    />
  );
};

export default DatePicker;
