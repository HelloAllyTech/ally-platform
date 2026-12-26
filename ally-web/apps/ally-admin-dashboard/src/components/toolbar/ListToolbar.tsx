import React, { useEffect, useRef, useState } from "react";

import { Search } from "lucide-react";

import { Button as DsButton, Input, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { Add, Close, Plus } from "@assets";
import { Button } from "@components";
import { ListToolbarProps, FilterChipProps } from "@components/types";
import { en } from "@constants";
import { formatCapitalizedEnum } from "@utils";

const SEARCH_DEBOUNCE_MS = 300;

export const ListToolbar: React.FC<ListToolbarProps> = ({
  searchValue,
  onSearchChange,
  placeholder = en.common.search,
  filter,
  filterChips,
  addFilterCta,
  action,
  secondaryAction,
  tertiaryAction,
  className,
  addFilterButtonRef,
  searchDebounceMs = SEARCH_DEBOUNCE_MS,
}) => {
  /**
   * The input is driven by local state so typing never waits on the parent; the parent is told
   * after `searchDebounceMs` of quiet. Without this every keystroke fired a refetch on Events,
   * Characters, Component Library, Blog and Users. Clear is immediate. An external change to
   * `searchValue` (e.g. a URL reset) is adopted unless it is just the echo of what we sent.
   */
  const [localValue, setLocalValue] = useState(searchValue);
  const lastSentRef = useRef(searchValue);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (searchValue !== lastSentRef.current) {
      lastSentRef.current = searchValue;
      setLocalValue(searchValue);
    }
  }, [searchValue]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const sendSearch = (value: string) => {
    clearTimeout(timerRef.current);
    lastSentRef.current = value;
    onSearchChange(value);
  };

  const handleSearchChange = (value: string) => {
    setLocalValue(value);
    clearTimeout(timerRef.current);
    if (value === "" || searchDebounceMs <= 0) {
      sendSearch(value);
      return;
    }
    timerRef.current = setTimeout(() => sendSearch(value), searchDebounceMs);
  };

  /**
   * The design-system search input, with a magnifier and a clear button laid out around it.
   *
   * `aria-label` carries the placeholder rather than a generic "Search", so a screen reader
   * announces which list is being searched.
   *
   * The clear button only mounts while there is text, and reports through onSearchChange like
   * every other keystroke.
   */
  const searchInput = (
    <div className="flex h-ds-control w-full max-w-xl items-center gap-ds-2 rounded-ds-control border border-ds-line-strong bg-ds-surface px-ds-3">
      <Search aria-hidden className="h-4 w-4 shrink-0 text-ds-muted" />
      <Input
        bare
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={localValue}
        onChange={event => handleSearchChange(event.target.value)}
      />
      {localValue !== "" && (
        <DsButton
          variant="ghost"
          size="xs"
          iconOnly
          aria-label={en.common.clearSearch}
          onClick={() => handleSearchChange("")}
          icon={<Close />}
        />
      )}
    </div>
  );

  const renderFilterChip = (chip: FilterChipProps) => {
    return (
      <div
        key={`${chip.label}-${chip.value}`}
        className="flex items-center text-typography-900 px-2 text-sm border border-border-light rounded-full"
      >
        <span className="mr-1 text-xs">{chip.label}:</span>
        <div className="flex">
          <TooltipProvider>
            <Tooltip label={formatCapitalizedEnum(chip.allValue.join(", "))}>
              <span className="font-medium mr-1 text-xs">{formatCapitalizedEnum(chip.value)}</span>
            </Tooltip>
          </TooltipProvider>
          <DsButton
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={`Clear ${chip.label}`}
            onClick={chip.onClear}
            icon={<Close />}
          />
        </div>
      </div>
    );
  };

  const addFilterButton = addFilterCta ? (
    <DsButton
      ref={addFilterButtonRef}
      variant="ghost"
      size="sm"
      onClick={addFilterCta.onClick}
      icon={<Plus />}
    >
      {addFilterCta.label}
    </DsButton>
  ) : null;

  const renderActionButton = (actionProps: typeof action) =>
    actionProps ? (
      <Button
        onClick={actionProps.onClick}
        variant={actionProps.variant}
        className={`inline-flex font-tertiary items-center text-sm font-medium px-4 py-2 rounded-full`}
      >
        {actionProps?.icon ? (
          <span className="mr-[1px] text-lg">{actionProps?.icon}</span>
        ) : (
          <Add />
        )}
        {actionProps.label}
      </Button>
    ) : null;

  return (
    // Below md the search row and the action buttons stack, and chips wrap under the search, so
    // a phone never has to squeeze the search field down to make room for the buttons.
    <div
      className={`flex flex-col items-stretch md:flex-row md:items-center justify-between gap-3 md:gap-4 min-h-[50px] ${className ?? ""}`}
    >
      <div className="flex flex-wrap md:flex-nowrap items-center gap-1 md:flex-1 min-w-0">
        {searchInput}
        {filter}
        {addFilterButton}
        {filterChips?.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap px-2">
            {filterChips?.map(chip => renderFilterChip(chip))}
          </div>
        )}
      </div>

      {/*
        Ordered least-primary first, so the primary action stays hard against the right edge
        where every other list in the console puts it.
      */}
      <div className="flex flex-wrap md:flex-nowrap max-md:empty:hidden items-center gap-2">
        {renderActionButton(tertiaryAction)}
        {renderActionButton(secondaryAction)}
        {renderActionButton(action)}
      </div>
    </div>
  );
};

export default ListToolbar;
