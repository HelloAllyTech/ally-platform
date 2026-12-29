import React, { useState, useRef, useEffect } from "react";

import { Input, StepButton } from "@ally-ui-mono/design-system";
import { isNonEmptyString, isNumber } from "@utils";

import { NumberInputProps } from "./types";
import { keyCodes } from "./utils";

export const NumberInput: React.FC<NumberInputProps> = ({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  placeholder = "0",
  disabled = false,
  className = "",
}) => {
  const normalizedValue = isNumber(value) ? value : 0;
  const hasValue = value !== undefined && value !== null;
  const [inputValue, setInputValue] = useState(hasValue ? normalizedValue.toString() : "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (value === "∞") setInputValue("∞");
    else if (value !== undefined && value !== null) {
      const next = isNumber(value) ? value : 0;
      setInputValue(next.toString());
    } else setInputValue("");
  }, [value]);

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = event.target.value;
    setInputValue(newValue);
  };

  const handleInputBlur = () => {
    const numValue = parseFloat(inputValue);
    if (isNaN(numValue) || !isNonEmptyString(inputValue)) {
      // If input is empty or invalid, keep it empty to show placeholder
      if (!isNonEmptyString(inputValue)) {
        setInputValue("");
      } else if (hasValue) {
        setInputValue(normalizedValue.toString());
      } else {
        setInputValue("");
      }
      onChange?.(null);
    } else {
      const clampedValue = Math.min(Math.max(numValue, min), max);
      setInputValue(clampedValue.toString());
      onChange?.(clampedValue);
    }
  };

  const handleIncrement = () => {
    if (disabled) return;
    const newValue = Math.min(normalizedValue + step, max);
    setInputValue(newValue.toString());
    onChange?.(newValue);
  };

  const handleDecrement = () => {
    if (disabled) return;
    const newValue = Math.max(normalizedValue - step, min);
    setInputValue(newValue.toString());
    onChange?.(newValue);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === keyCodes.arrowUp) {
      event.preventDefault();
      handleIncrement();
    } else if (event.key === keyCodes.arrowDown) {
      event.preventDefault();
      handleDecrement();
    }
  };

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <div className="w-[70%] min-w-[60px] pr-8">
        <Input
          ref={inputRef}
          bare
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          maxLength={7}
        />
      </div>

      <div className="absolute left-[70px] flex flex-col gap-2">
        <StepButton
          direction="up"
          aria-label="Increase"
          onClick={handleIncrement}
          disabled={disabled || normalizedValue >= max}
        />
        <StepButton
          direction="down"
          aria-label="Decrease"
          onClick={handleDecrement}
          disabled={disabled || normalizedValue <= min}
        />
      </div>
    </div>
  );
};

export default NumberInput;
