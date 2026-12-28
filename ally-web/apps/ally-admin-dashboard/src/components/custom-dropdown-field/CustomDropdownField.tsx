import { useCallback, useEffect, useRef, useState } from "react";

import { Input } from "@ally-ui-mono/design-system";
import { ArrowSolid } from "@assets";
import { en } from "@constants";
import { useClickOutside, useDebounce } from "@hooks";

const DEBOUNCE_DELAY = 500;

interface CustomDropdownFieldProps {
  isSearchable?: boolean;
  handleSearchTextChange?: (searchTerm: string) => void;
  onHandleSelect: (option: { value: string; label: string }) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  defaultOption?: { value: string; label: string };
  customStyle?: any;
}

export const CustomDropdownField: React.FC<CustomDropdownFieldProps> = ({
  isSearchable = false,
  handleSearchTextChange = () => {},
  onHandleSelect = () => {},
  options,
  placeholder = en.common.select,
  defaultOption,
  customStyle = {},
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedOption, setSelectedOption] = useState<{ value: string; label: string } | null>(
    defaultOption?.value && defaultOption?.label ? defaultOption : null,
  );
  const dropdownRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => setIsOpen(false), []);
  useClickOutside(dropdownRef, handleClose);

  // Sync with defaultOption when it has valid value and label (adjusted during render)
  const [syncedDefault, setSyncedDefault] = useState(defaultOption);
  if (syncedDefault !== defaultOption) {
    setSyncedDefault(defaultOption);
    if (defaultOption?.value && defaultOption?.label) {
      setSelectedOption(defaultOption);
    } else if (defaultOption === null) {
      setSelectedOption(null);
    }
  }

  useEffect(() => {
    if (isOpen) handleSearchTextChange?.("");
  }, [isOpen, handleSearchTextChange]);

  const handleSelect = (option: { value: string; label: string }) => {
    setSelectedOption(option);
    onHandleSelect?.(option);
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

  const renderDropdown = () => {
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
        ) : (
          options.map(option => (
            <div
              key={option.value}
              className={`ds-type-body-compact px-3 py-2 cursor-pointer transition-colors ${
                option.value === selectedOption?.value
                  ? "bg-ds-accent-soft text-ds-accent font-semibold"
                  : "text-ds-ink hover:bg-ds-sunken"
              }`}
              onClick={() => handleSelect(option)}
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

  return (
    <div className="flex flex-col gap-2" ref={dropdownRef}>
      <div className="relative">
        <div
          style={customStyle}
          className="w-full rounded-ds-control border border-ds-line-strong px-3 py-1 bg-ds-surface ds-type-body cursor-pointer flex items-center justify-between focus-within:outline focus-within:outline-2 focus-within:outline-ds-accent"
          onClick={() => setIsOpen(prev => !prev)}
        >
          <span className={selectedOption?.label ? "text-ds-ink" : "text-ds-muted"}>
            {selectedOption?.label || placeholder}
          </span>
          <span
            className={`text-ds-muted transition-transform ${isOpen ? "-rotate-90" : "rotate-90"}`}
          >
            <ArrowSolid />
          </span>
        </div>

        {isOpen && renderDropdown()}
      </div>
    </div>
  );
};
