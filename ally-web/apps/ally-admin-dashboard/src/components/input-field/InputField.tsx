import { useEffect } from "react";

import { Input, Textarea } from "@ally-ui-mono/design-system";
import { InfoIcon } from "@assets";
import { InputFieldProps } from "@components/types";
import { FORM_FIELD_TYPES } from "@constants";
import { isNonEmptyString } from "@utils";

import { TooltipHint } from "../app-tooltip";

// The library textarea sizes by rows, not pixels: one row for about this many pixels of the old minHeight.
const TEXTAREA_ROW_HEIGHT = 20;

export const InputField: React.FC<InputFieldProps> = ({
  label,
  id,
  formMethods,
  multiline = false,
  placeholder = "",
  type = FORM_FIELD_TYPES.TEXT,
  minHeight = "200",
  infoIconContent,
  isMandatory = false,
  maxLength,
  defaultValue = "",
  disabled = false,
  regenerateButton,
  enhanceButton,
  tooltipLocation,
}) => {
  const isAgeField = id === "age";
  const MAX_AGE = 150;
  const MIN_AGE = 0;

  const handleFieldChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    registerResult.onChange(e);
    if (isAgeField) {
      const value = e.target.value;
      if (Number(value) < MIN_AGE) formMethods.setValue(id, MIN_AGE.toString());
      else if (Number(value) > MAX_AGE) formMethods.setValue(id, MAX_AGE.toString());
    }
  };

  const handleAgeKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isAgeField) return;
    const allowedNavigationKeys = [
      "Backspace",
      "Delete",
      "Tab",
      "ArrowLeft",
      "ArrowRight",
      "Home",
      "End",
    ];
    if (allowedNavigationKeys.includes(event.key)) return;

    const isDigit = /^[0-9]$/.test(event.key);
    if (!isDigit) {
      event.preventDefault();
    }
  };

  const handleAgePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    if (!isAgeField) return;
    const pastedText = event.clipboardData.getData("text");
    if (!/^\d+$/.test(pastedText)) {
      event.preventDefault();
    }
  };

  const handleAgeInput = (event: React.FormEvent<HTMLInputElement>) => {
    if (!isAgeField) return;
    const inputElement = event.currentTarget;
    const sanitizedValue = inputElement.value.replace(/\D+/g, "");
    if (sanitizedValue !== inputElement.value) {
      inputElement.value = sanitizedValue;
    }
  };

  useEffect(() => {
    // if the url contains edit, don't set the default value (Edit flow)
    if (window.location.pathname.includes("edit") && id === "prompt") return;

    if (!isNonEmptyString(formMethods.getValues(id)) && isNonEmptyString(defaultValue)) {
      formMethods.setValue(id, defaultValue);
    }
  }, [formMethods, id, defaultValue]);

  const inputTrack = formMethods.watch(id, "") || "";
  const {
    formState: { errors },
    register,
  } = formMethods;
  const requiredErrorMessage = isMandatory ? `${label} is required` : false;
  const registerResult = register(id, { required: requiredErrorMessage });
  return (
    <div className="flex flex-col gap-2">
      {(label || regenerateButton || enhanceButton) && (
        <div className="flex justify-between items-center gap-2">
          {label ? (
            <label
              htmlFor="title"
              className="ds-type-label text-ds-ink cursor-pointer flex items-center gap-1"
            >
              {label}
              {isMandatory && <span className="text-ds-danger">*</span>}
              {infoIconContent && <InfoIcon />}
              {tooltipLocation && <TooltipHint location={tooltipLocation} />}
            </label>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {regenerateButton}
            {enhanceButton}
          </div>
        </div>
      )}
      <div className="relative mb-4">
        {multiline ? (
          <Textarea
            {...registerResult}
            id={id}
            maxLength={maxLength}
            placeholder={placeholder}
            disabled={disabled}
            rows={Math.max(4, Math.round(Number(minHeight) / TEXTAREA_ROW_HEIGHT))}
            aria-invalid={errors[id] ? true : undefined}
          />
        ) : (
          <Input
            {...registerResult}
            id={id}
            type={type}
            {...(maxLength && { maxLength })}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={errors[id] ? true : undefined}
            {...(isAgeField
              ? {
                  inputMode: "numeric",
                  pattern: "[0-9]*",
                  step: 1,
                  onKeyDown: handleAgeKeyDown,
                  onPaste: handleAgePaste,
                  onInput: handleAgeInput,
                }
              : {})}
            onChange={handleFieldChange}
          />
        )}
        {maxLength && type === FORM_FIELD_TYPES.TEXT && (
          <span
            className={`absolute right-2 ds-type-caption text-ds-muted ${
              multiline ? "bottom-0 -translate-y-1/2" : "top-1/2 -translate-y-1/2"
            }`}
          >
            {inputTrack.length}/{maxLength}
          </span>
        )}
        {errors[id] && (
          <p
            className={`absolute ${multiline ? "bottom-[-20px]" : "bottom-[-25px]"} text-ds-danger ds-type-caption`}
          >
            {errors[id].message}
          </p>
        )}
      </div>
    </div>
  );
};
