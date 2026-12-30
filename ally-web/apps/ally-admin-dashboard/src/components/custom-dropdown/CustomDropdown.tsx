import { useState, useRef, useCallback, useEffect } from "react";

import { createPortal } from "react-dom";

import { Input } from "@ally-ui-mono/design-system";
import { ArrowSolid } from "@assets";
import { en } from "@constants";
import { useCreatePortal } from "@hooks";
import { Option, UserRoles } from "@types";
import { formatCapitalizedEnum } from "@utils";

interface CustomDropdownProps {
  label: string;
  options: Option[] | UserRoles[];
  value: string | number;
  onChange: (value: string | number) => void;
  placeholder?: string;
  required?: boolean;
  searchable?: boolean;
  /**
   * S-151: options are names (an organisation's), shown exactly as typed. Without it an option is
   * read as a code ("SUPER_ADMIN" → "Super admin"), which lower-cases a name after its first letter.
   */
  verbatim?: boolean;
  /** The options are still being fetched: the open list says so instead of "No options". */
  loading?: boolean;
}

export const CustomDropdown: React.FC<CustomDropdownProps> = ({
  label,
  options,
  value,
  onChange,
  placeholder = en.userManagement.selectOrg,
  required = false,
  searchable = false,
  verbatim = false,
  loading = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const dropdownPosition = useCreatePortal(triggerRef, isOpen, {
    matchTriggerWidth: true,
    dropdownHeight: 240,
  });

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setSearchQuery("");
  }, []);

  useEffect(() => {
    if (!isOpen) return () => {};
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current?.contains(target) || portalRef.current?.contains(target)) {
        return;
      }
      handleClose();
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, handleClose]);

  useEffect(() => {
    if (isOpen && searchable) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [isOpen, searchable]);

  const getOptionId = (option: Option | UserRoles): string | number => {
    return option.id;
  };

  const getOptionValue = (option: Option | UserRoles): string => {
    return "value" in option ? option.value : option.name;
  };

  const selectedOption = options.find(opt => getOptionId(opt).toString() === value.toString());

  const filteredOptions =
    searchable && searchQuery
      ? options.filter(opt => getOptionValue(opt).toLowerCase().includes(searchQuery.toLowerCase()))
      : options;

  const handleSelect = (optionId: string | number) => {
    onChange(optionId);
    setIsOpen(false);
    setSearchQuery("");
  };

  return (
    <div className="flex flex-col gap-2" ref={dropdownRef}>
      <label className="ds-type-body-compact text-ds-ink cursor-pointer">
        {label}
        {required && <span className="text-ds-danger">*</span>}
      </label>
      <div className="relative" ref={triggerRef}>
        <div
          className="border border-ds-line-strong rounded-ds-control px-3 py-2 bg-ds-surface w-full outline-none ds-type-body cursor-pointer flex items-center justify-between hover:border-ds-muted transition-colors"
          onClick={() => setIsOpen(!isOpen)}
        >
          <span className={selectedOption ? "text-ds-ink" : "text-ds-muted"}>
            {selectedOption ? getOptionValue(selectedOption) : placeholder}
          </span>

          <div
            className={`text-ds-muted transition-transform duration-200 ${isOpen ? "-rotate-90" : "rotate-90"}`}
          >
            <ArrowSolid />
          </div>
        </div>

        {isOpen &&
          dropdownPosition &&
          createPortal(
            <div
              ref={portalRef}
              className="fixed bg-ds-surface border border-ds-line rounded-ds-control shadow-ds-float z-[9999] animate-fadeIn flex flex-col"
              style={{
                top: dropdownPosition.top,
                left: dropdownPosition.left,
                width: dropdownPosition.width,
                maxHeight: "240px",
              }}
            >
              {searchable && (
                <div className="px-2 pt-2 pb-1 border-b border-ds-line sticky top-0 bg-ds-surface">
                  <Input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search..."
                    onClick={e => e.stopPropagation()}
                  />
                </div>
              )}
              <div className="overflow-auto custom-scrollbar flex-1">
                {filteredOptions.length === 0 ? (
                  <div role="status" className="ds-type-body-compact px-3 py-2 text-ds-muted">
                    {loading ? en.common.loading : en.common.noOptionsAvailable}
                  </div>
                ) : (
                  filteredOptions.map(option => {
                    const optionId = getOptionId(option);
                    const optionValue = getOptionValue(option);
                    const isSelected = optionId.toString() === value.toString();

                    return (
                      <div
                        key={optionId}
                        className={`ds-type-body-compact px-3 py-2 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-ds-accent-soft text-ds-accent font-semibold"
                            : "text-ds-ink hover:bg-ds-sunken"
                        }`}
                        onClick={() => handleSelect(optionId)}
                      >
                        <div className="ds-type-body-compact flex items-center justify-between">
                          <span>{verbatim ? optionValue : formatCapitalizedEnum(optionValue)}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )}
      </div>
    </div>
  );
};
