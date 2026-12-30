import { forwardRef, type InputHTMLAttributes } from "react";

import { stripStyle, type NoStyle } from "../lib/types";

export type ChoiceInputProps = NoStyle<Omit<InputHTMLAttributes<HTMLInputElement>, "type">> & {
  type: "checkbox" | "radio";
};

/**
 * The browser's own checkbox or radio, in the accent colour, for a row the screen draws itself (a
 * whole clickable card, a lettered option). Wrap it and its text in a `<label>`; for an ordinary
 * labelled checkbox or radio list use `Checkbox` or `RadioGroup` instead.
 */
export const ChoiceInput = forwardRef<HTMLInputElement, ChoiceInputProps>((props, ref) => (
  <input
    ref={ref}
    {...stripStyle(props)}
    className="m-0 h-[18px] w-[18px] flex-none cursor-pointer accent-ds-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent disabled:cursor-not-allowed"
  />
));
ChoiceInput.displayName = "ChoiceInput";
