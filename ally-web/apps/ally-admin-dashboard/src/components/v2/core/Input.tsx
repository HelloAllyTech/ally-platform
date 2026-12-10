import React from "react";

/** A single-line text field (also number, search, url, tel, email, time...). */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className = "", ...rest }, ref) => (
    <input ref={ref} className={`ally-input ${className}`.trim()} {...rest} />
  ),
);
Input.displayName = "Input";

/** A multi-line text field. */
export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className = "", ...rest }, ref) => (
  <textarea ref={ref} className={`ally-input ${className}`.trim()} {...rest} />
));
Textarea.displayName = "Textarea";
