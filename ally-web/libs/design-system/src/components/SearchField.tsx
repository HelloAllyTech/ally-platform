import { useEffect, useId, useState, type FormEvent } from "react";

import { Search, X } from "lucide-react";

import { Button } from "./Button";
import { Input } from "./Field";
import { cx } from "../lib/cx";

export interface SearchFieldProps {
  /** Called with the text when the form is submitted or a suggestion is picked. */
  onSearch: (term: string) => void;
  /** The text to start from; a later non-empty change replaces what is typed. */
  initialValue?: string;
  /** Words offered under the field while it has focus, filtered by what is typed. */
  suggestions?: string[];
  /** Hint inside the field; also its accessible name. */
  placeholder: string;
  /** Names the clear button. Default "Clear search". */
  clearLabel?: string;
  /** The most characters the field takes. Default 150. */
  maxLength?: number;
}

/**
 * A search box: a magnifier, a type-ahead of suggestions, and a clear button. Submitting (Enter) or
 * choosing a suggestion calls `onSearch`.
 */
export function SearchField({
  onSearch,
  initialValue = "",
  suggestions = [],
  placeholder,
  clearLabel = "Clear search",
  maxLength = 150,
}: SearchFieldProps) {
  const [term, setTerm] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (initialValue.length > 0) setTerm(initialValue);
  }, [initialValue]);

  const shown = suggestions.filter(s => s.toLowerCase().includes(term.toLowerCase()));
  const listed = open && shown.length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(term);
    setOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const choose = (option: string) => {
    const value = option.slice(0, maxLength);
    setTerm(value);
    setOpen(false);
    if (value) onSearch(value);
  };

  return (
    <form onSubmit={submit} role="search" className="w-full">
      <div className="relative w-full">
        <div className="flex h-11 items-center gap-ds-2 rounded-ds-card border border-ds-line bg-ds-surface px-ds-3 text-ds-ink focus-within:border-ds-accent sm:h-14">
          <Search aria-hidden className="h-4 w-4 shrink-0 text-ds-muted" />
          <Input
            bare
            type="search"
            role="combobox"
            aria-expanded={listed}
            aria-controls={listed ? listId : undefined}
            aria-autocomplete="list"
            aria-label={placeholder}
            placeholder={placeholder}
            value={term}
            maxLength={maxLength}
            onChange={e => setTerm(e.target.value.slice(0, maxLength))}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
          />
          {term && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              iconOnly
              aria-label={clearLabel}
              icon={<X aria-hidden />}
              onClick={() => setTerm("")}
            />
          )}
        </div>
        {listed && (
          <ul
            id={listId}
            role="listbox"
            className={cx(
              "absolute left-0 right-0 top-full z-50 m-0 max-h-72 list-none overflow-y-auto border border-t-0 border-ds-line bg-ds-surface p-0 shadow-ds-float",
            )}
          >
            {shown.map(option => (
              <li
                key={option}
                role="option"
                aria-selected={false}
                className="ds-type-body-compact flex h-12 cursor-pointer items-center gap-ds-2 px-ds-4 text-ds-ink transition-colors duration-ds-fast ease-ds-standard hover:bg-ds-sunken"
                onMouseDown={e => {
                  e.preventDefault();
                  choose(option);
                }}
              >
                <Search aria-hidden className="h-4 w-4 shrink-0 text-ds-muted" />
                {option}
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
}
