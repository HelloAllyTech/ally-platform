import { FC, useId, WheelEventHandler } from "react";

import { Input, Textarea } from "@ally-ui-mono/design-system";
import { formFieldProtectionProps } from "@constants/formFieldProtection";

import { TextFieldProps } from "./types";

const TextField: FC<TextFieldProps> = ({
  className,
  disabled,
  errorMessage,
  errors,
  fullWidth = true,
  id,
  inputRef,
  InputProps,
  label,
  multiline = false,
  name,
  onChange,
  register,
  rows = 1,
  showBorder = true,
  value,
  hideError = true,
  type,
  onWheel,
  ...props
}) => {
  // <input type="number"> silently increments/decrements on scroll when
  // focused — a well-known browser quirk. Blurring on wheel lets the page
  // keep scrolling normally instead of mutating the value the user typed.
  const handleWheel: WheelEventHandler<HTMLElement> = e => {
    if (type === "number") {
      (e.target as HTMLElement).blur();
    }
    (onWheel as WheelEventHandler<HTMLElement> | undefined)?.(e);
  };

  const errorText = (errors?.[name ?? ""]?.message as string) || errorMessage;
  const invalid = !!errors?.[name ?? ""] || !!errorMessage;
  // Each field needs a UNIQUE, stable id. The old `"text-field"` constant gave
  // every field the same id, which breaks label↔input association and lets the
  // browser's autofill/password manager treat them as one group — a known cause
  // of focus being stolen after a single keystroke.
  const generatedId = useId();
  const fieldId = id || name || generatedId;

  const registerProps = register && name ? register(name) : {};

  const sharedProps = {
    id: fieldId,
    "aria-label": label || name || "input",
    "aria-invalid": invalid || undefined,
    disabled,
    value,
    readOnly: InputProps?.readOnly,
    ref: inputRef,
    onWheel: handleWheel,
    // Callers can still override the protection hints via `props`.
    ...formFieldProtectionProps,
    ...registerProps,
    ...(onChange ? { onChange } : {}),
    ...(props as Record<string, unknown>),
  };

  const controlProps = sharedProps as Record<string, unknown>;
  // Callers still pass a size and inline styles; the design-system control has one size and
  // takes no styles, so they are kept off the DOM element.
  delete controlProps.fieldSize;
  delete controlProps.inputStyles;

  // The library control draws its red border only inside a `Field`; this one has its own label
  // and error line, so the invalid border is set from here.
  const inputElement = (
    <div
      className={invalid ? "[&_input]:border-ds-danger [&_textarea]:border-ds-danger" : undefined}
    >
      {multiline ? (
        <Textarea {...controlProps} rows={rows} />
      ) : (
        <Input {...controlProps} type={type} />
      )}
    </div>
  );

  const hasAdornment = !!InputProps?.startAdornment || !!InputProps?.endAdornment;

  return (
    <div className={`flex flex-col ${fullWidth ? "w-full" : ""} ${className ?? ""}`}>
      {label && <span className="text-xs text-typography-700">{label}</span>}
      {
        // Always the same wrapper around `inputElement`, whether or not an
        // adornment is present — only its className (and the adornments
        // themselves) vary. Conditionally swapping this div in and out (as
        // this used to) changes inputElement's position in the tree the
        // instant one appears or disappears; the Enhance wand only shows for
        // non-empty text, so that happened on literally the first keystroke,
        // unmounting the real <TextArea> mid-edit and losing both the
        // keystroke and focus. Confirmed via a screen recording 2026-11:
        // typing one letter cleared the field and dropped focus entirely.
        //
        // `relative` is load-bearing: adornments (the Enhance wand) pin
        // themselves with `absolute bottom-2 right-2`, which needs THIS row to
        // be their containing block. MUI's InputBase used to provide that; the
        // Legacy migration dropped it, and the legacy system's autoAlign Tooltip wrapper
        // deliberately does not set `position: relative` either — so every
        // field's wand escaped and stacked in the corner of the page's
        // `relative` scroll panel, where only the last one in DOM order was
        // clickable.
      }
      <div
        className={
          hasAdornment
            ? `relative flex items-center gap-2 w-full ${showBorder ? "border border-ds-line rounded-ds-sm" : ""}`
            : "w-full"
        }
      >
        {InputProps?.startAdornment}
        <div className="flex-1 min-w-0">{inputElement}</div>
        {InputProps?.endAdornment}
      </div>
      {!hideError && <span className="text-xs text-destructive-500 h-[16px]">{errorText}</span>}
    </div>
  );
};

export default TextField;
