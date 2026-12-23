import React, { useEffect, useRef, useState } from "react";

import { Search as CarbonSearch } from "@ally-ui-mono/ui-shared";
import { Add, Close, Plus } from "@assets";
import { Button } from "@components";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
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
   * Carbon's Search, replacing a hand-rolled input that reimplemented what Carbon already
   * ships: the magnifier, the conditional clear button, and the focus treatment. Those three
   * are gone from this file rather than restyled — the point of the swap is to stop maintaining
   * a parallel search field.
   *
   * `size="md"` is 40px, the height the old input worked out to, so none of the 32 toolbars
   * that render this shift vertically.
   *
   * `labelText` is REQUIRED by Carbon and visually hidden. It carries the placeholder rather
   * than a generic "Search", so a screen reader announces which list is being searched — the
   * old input had no label at all.
   *
   * `onClear` does not clear a controlled value by itself; it only reports the click, so the
   * write still goes through onSearchChange like every other keystroke.
   */
  const searchInput = (
    <div className="w-full max-w-xl">
      <CarbonSearch
        size="md"
        labelText={placeholder}
        placeholder={placeholder}
        value={localValue}
        onChange={event => handleSearchChange(event.target.value)}
        onClear={() => handleSearchChange("")}
      />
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
          <Tooltip label={formatCapitalizedEnum(chip.allValue.join(", "))} align="top">
            <span className="font-medium mr-1 text-xs">{formatCapitalizedEnum(chip.value)}</span>
          </Tooltip>
          <button
            type="button"
            onClick={chip.onClear}
            className="inline-flex h-8 w-8 -mr-2 items-center justify-center md:h-auto md:w-auto md:mr-0 text-typography-800 hover:text-typography-900"
          >
            <Close />
          </button>
        </div>
      </div>
    );
  };

  const addFilterButton = addFilterCta ? (
    <button
      ref={addFilterButtonRef}
      onClick={addFilterCta.onClick}
      type="button"
      className="inline-flex min-h-[40px] md:min-h-0 items-center text-typography-800 hover:text-typography-900 text-xs"
    >
      <span className="mr-1 text-base p-[1px]">
        <Plus />
      </span>
      {addFilterCta.label}
    </button>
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
