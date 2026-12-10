import React from "react";

// Types with no box of their own to draw: a file picker, a slider, a colour well.
const BARE_TYPES = new Set(["file", "hidden", "range", "color", "image"]);
const BOX_TYPES = new Set(["checkbox", "radio"]);

/**
 * Every `<input>`. A text-like type (text, number, search, url, tel, email, time...) is the
 * field look; checkbox and radio are the small accent-coloured box; a file picker, slider or
 * colour well keeps the browser's own control.
 */
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className = "", type, ...rest }, ref) => {
  const look =
    type && BOX_TYPES.has(type) ? "ally-box" : type && BARE_TYPES.has(type) ? "" : "ally-input";
  return <input ref={ref} type={type} className={`${look} ${className}`.trim()} {...rest} />;
});
Input.displayName = "Input";

/** A multi-line text field. */
export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className = "", ...rest }, ref) => (
  <textarea ref={ref} className={`ally-input ${className}`.trim()} {...rest} />
));
Textarea.displayName = "Textarea";
