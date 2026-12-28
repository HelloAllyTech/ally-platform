import { useCallback, useEffect, useRef, useState } from "react";

import { Controller } from "react-hook-form";

import { Input } from "@ally-ui-mono/design-system";
import { ArrowSolid, Close } from "@assets";
import { DropdownFieldProps } from "@components/types";
import { en } from "@constants";
import { useClickOutside, useDebounce } from "@hooks";

const DEBOUNCE_DELAY = 500;

export const DropdownField: React.FC<DropdownFieldProps & { "data-testid"?: string }> = ({
  label,
  id,
  formMethods,
  isSearchable = false,
  handleSearchTextChange = () => {},
  options,
  placeholder = en.common.select,
  isMandatory = false,
  defaultOption,
  optionsRenderer,
  onClose,
  allowDeselect = false,
  borderless = false,
  value: controlledValue,
  onChange: controlledOnChange,
  "data-testid": dataTestId,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => setIsOpen(false), []);
  useClickOutside(dropdownRef, handleClose);

  // Controlled mode: driven by value/onChange instead of react-hook-form.
  const isControlled = controlledValue !== undefined && typeof controlledOnChange === "function";
  const control = formMethods?.control;
  const getValues = formMethods?.getValues;

  useEffect(() => {
    if (isOpen) handleSearchTextChange?.("");
    if (!isOpen) onClose?.();
  }, [isOpen, handleSearchTextChange, onClose]);

  const handleSelect = (field: any, value: string) => {
    if (allowDeselect && field.value === value) {
      field.onChange("");
    } else {
      field.onChange(value);
    }
    setIsOpen(false);
  };

  // Debounced search handler
  const debouncedSearch = useDebounce((searchTerm: string) => {
    handleSearchTextChange?.(searchTerm);
  }, DEBOUNCE_DELAY);

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const searchTerm = event.target.value;
    debouncedSearch(searchTerm);
  };

  const renderDropdown = (field: { value: string }) => {
    return (
      <div className="absolute left-0 top-full mt-1 w-full bg-ds-surface border border-ds-line rounded-ds-control shadow-ds-float max-h-60 overflow-auto z-10 custom-scrollbar">
        {isSearchable && (
          <div className="sticky top-0 p-2 bg-ds-surface">
            <Input type="text" placeholder={en.common.search} onChange={handleTextChange} />
          </div>
        )}
        {options.length === 0 ? (
          <div className="ds-type-body-compact px-3 py-2 text-ds-muted">
            {en.common.noOptionsAvailable}
          </div>
        ) : optionsRenderer ? (
          options.map(option =>
            optionsRenderer(option, (value: string) => handleSelect(field, value)),
          )
        ) : (
          options.map(option => (
            <div
              key={option.value}
              className={`ds-type-body-compact px-3 py-2 cursor-pointer transition-colors ${
                option.value === field.value
                  ? "bg-ds-accent-soft text-ds-accent font-semibold"
                  : "text-ds-ink hover:bg-ds-sunken"
              }`}
              onClick={() => handleSelect(field, option.value)}
            >
              <div className="ds-type-body flex items-center justify-between">
                <span>{option.label}</span>
              </div>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderField = (field: { value: string; onChange: (value: string) => void }) => {
    const selected = options.find(option => option.value === field.value);
    return (
      <>
        <div
          className={
            borderless
              ? "w-full bg-transparent py-2 text-left flex items-center justify-between cursor-pointer text-ds-ink"
              : "w-full rounded-ds-control border border-ds-line-strong px-3 py-1 bg-ds-surface ds-type-body cursor-pointer flex items-center justify-between focus-within:outline focus-within:outline-2 focus-within:outline-ds-accent"
          }
          onClick={() => setIsOpen(prev => !prev)}
        >
          <span
            className={
              selected || defaultOption
                ? "text-ds-ink truncate mr-1"
                : "text-ds-muted truncate mr-1"
            }
          >
            {selected ? selected.label : defaultOption || placeholder}
          </span>
          <div className="flex items-center gap-2">
            {allowDeselect && selected && (
              <span
                className="text-ds-muted hover:text-ds-ink transition-colors p-1 rounded-ds-full cursor-pointer flex items-center justify-center"
                onClick={e => {
                  e.stopPropagation();
                  field.onChange("");
                }}
              >
                <Close className="w-4 h-4" />
              </span>
            )}
            <span className={`text-ds-muted transition-transform ${isOpen ? "rotate-180" : ""}`}>
              <ArrowSolid />
            </span>
          </div>
        </div>

        {isOpen && renderDropdown(field)}
      </>
    );
  };

  return (
    <div className="flex flex-col gap-2" ref={dropdownRef} data-testid={dataTestId}>
      <div className="relative">
        {isControlled ? (
          renderField({
            value: controlledValue as string,
            onChange: controlledOnChange as (value: string) => void,
          })
        ) : (
          <Controller
            name={id}
            control={control}
            defaultValue={getValues?.(id) ?? ""}
            rules={{ required: isMandatory ? `${label} is required` : false }}
            render={({ field }) => renderField(field)}
          />
        )}
      </div>
    </div>
  );
};
