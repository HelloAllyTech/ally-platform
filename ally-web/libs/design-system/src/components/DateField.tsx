import { forwardRef, type InputHTMLAttributes } from "react";

import { Input } from "./Field";
import { stripStyle, type NoStyle } from "../lib/types";

export type DateFieldProps = NoStyle<Omit<InputHTMLAttributes<HTMLInputElement>, "type">> & {
  kind?: "date" | "time" | "datetime-local";
};

/** Date and time entry uses the platform picker: accessible, localised and touch-friendly for free. Wrap in Field for a label. */
export const DateField = forwardRef<HTMLInputElement, DateFieldProps>(
  ({ kind = "date", ...rest }, ref) => {
    return <Input ref={ref} type={kind} {...stripStyle(rest)} />;
  },
);
