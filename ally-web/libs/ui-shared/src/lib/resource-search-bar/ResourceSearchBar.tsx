"use client";

import { FC, useState, useEffect } from "react";

import { Search as SearchIcon, X } from "lucide-react";

import { Button, Input } from "@ally-ui-mono/design-system";

import { SearchVariant } from "../../types";

/**
 * Props for SearchBar component.
 */

export interface SearchBarProps {
  onSearch: (searchTerm: string) => void;
  initialValue?: string;
  suggestions?: string[];
  mode?: SearchVariant;
  placeholder?: string;
}

const MAX_CHARACTER_LIMIT = 150;

/**
 * SearchBar component provides a search input with suggestions and autocomplete.
 * @component
 * @param {SearchBarProps} props - Props for SearchBar
 */
const SearchBar: FC<SearchBarProps> = ({
  onSearch,
  initialValue = "",
  suggestions = [],
  mode = SearchVariant.LIGHT,
  placeholder,
}) => {
  // Initialize with initialValue to match server render
  const [searchTerm, setSearchTerm] = useState(initialValue);
  const [isOpen, setIsOpen] = useState(false);

  // Only update after mount to prevent hydration mismatch
  useEffect(() => {
    if (initialValue?.length > 0 && initialValue !== searchTerm) {
      setSearchTerm(initialValue);
    }
  }, [initialValue]);

  /**
   * Handles form submission and triggers the onSearch callback.
   * @param {React.FormEvent} event
   */
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSearch(searchTerm);
    // Only access document in browser environment
    if (typeof window !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  /**
   * Handles selecting a suggestion from the dropdown.
   * @param {string} option
   */
  const handleSelectOption = (option: string) => {
    const limitedValue = option.slice(0, MAX_CHARACTER_LIMIT);
    setSearchTerm(limitedValue);
    setIsOpen(false);
    if (limitedValue) onSearch(limitedValue);
  };

  const label = placeholder || "Need guidance? Search here..";
  const panel =
    mode === SearchVariant.DARK ? "bg-ds-sunken text-ds-ink" : "bg-ds-surface text-ds-ink";

  const filteredSuggestions = suggestions.filter(option =>
    option.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <form onSubmit={handleSubmit} className="w-full" data-testid="search-bar-form">
      <div className="relative w-full h-9 sm:h-14" data-testid="search-bar-autocomplete">
        <div
          className={`flex h-full items-center gap-ds-2 rounded-ds-card border border-ds-line px-ds-3 ${panel}`}
        >
          <SearchIcon aria-hidden size={16} className="shrink-0 text-ds-muted" />
          <Input
            bare
            id="resource-search-bar-input"
            type="search"
            aria-label={label}
            data-testid="search-bar-input"
            placeholder={label}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value.slice(0, MAX_CHARACTER_LIMIT))}
            onFocus={() => setIsOpen(true)}
            onBlur={() => setIsOpen(false)}
          />
          {searchTerm && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              iconOnly
              aria-label="Clear search"
              icon={<X aria-hidden />}
              onClick={() => setSearchTerm("")}
            />
          )}
        </div>
        {isOpen && filteredSuggestions.length > 0 && (
          <ul
            className={`absolute left-0 right-0 top-full z-50 max-h-72 overflow-y-auto rounded-b-ds-card border border-ds-line ${panel}`}
          >
            {filteredSuggestions.map(option => (
              <li
                key={option}
                data-testid={`search-bar-option-${option.toLowerCase().replace(/\s+/g, "-")}`}
                className="flex h-12 cursor-pointer items-center pl-ds-4 ds-type-body-compact text-ds-ink transition-colors hover:bg-ds-sunken"
                onMouseDown={e => {
                  e.preventDefault();
                  handleSelectOption(option);
                }}
              >
                <SearchIcon
                  size={16}
                  className="mr-ds-2 text-ds-muted"
                  data-testid="search-bar-option-icon"
                />
                {option}
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
};

export default SearchBar;
