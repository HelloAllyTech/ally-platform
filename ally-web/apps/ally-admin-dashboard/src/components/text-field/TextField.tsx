import { FC, useId } from "react";

import { Field, Input, Textarea } from "@ally-ui-mono/design-system";

import { TextFieldProps } from "../types";

export const TextField: FC<TextFieldProps> = ({
  className,
  disabled,
  errorMessage,
  errors,
  // The library control has one size; the prop stays so callers do not change.
  fieldSize: _fieldSize = "small",
  fullWidth = true,
  // The library controls take no style; the prop stays so callers do not change.
  inputStyles: _inputStyles,
  label,
  multiline = false,
  name,
  onChange,
  register,
  rows = 1,
  showBorder = true,
  value,
  hideError = true,
  ...props
}) => {
  // The library controls have one size and take no style; the props stay so callers do not change.
  void _fieldSize;
  void _inputStyles;
  const generatedId = useId();
  const fieldId = name || generatedId;

  const isInvalid = !!(name && errors?.[name]) || !!errorMessage;
  const invalidText = (name && (errors?.[name]?.message as string)) || errorMessage || undefined;
  const registerProps = register && name ? register(name) : {};

  const sharedProps = {
    id: fieldId,
    "aria-label": label ?? "",
    "aria-invalid": isInvalid || undefined,
    bare: !showBorder,
    disabled,
    value,
    ...registerProps,
    ...(onChange && { onChange }),
    // Remaining native input attributes (type, inputMode, placeholder, ...) are forwarded to the
    // underlying control. Cast because the input handler types are wider than the textarea's.
    ...(props as any),
  };

  const control = multiline ? (
    <Textarea {...sharedProps} rows={rows} />
  ) : (
    <Input {...sharedProps} />
  );

  const showError = isInvalid && !hideError && Boolean(invalidText);

  return (
    <div className={`flex flex-col ${fullWidth ? "w-full" : ""} ${className ?? ""}`}>
      {label && !showError && <span className="text-xs text-typography-800">{label}</span>}
      {showError ? (
        <Field id={fieldId} label={label ?? ""} error={invalidText}>
          {control}
        </Field>
      ) : (
        control
      )}
    </div>
  );
};
