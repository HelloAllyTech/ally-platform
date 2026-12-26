"use client";
import React, { useEffect, useState } from "react";

import { Button, Checkbox, Input, Popover } from "@ally-ui-mono/design-system";

import DateFilterUI from "./DateFilterUI";
import { FilterPopoverProps, FilterType } from "./types";

/**
 * Props for the FilterPopover component.
 * @template T - The type of data for each row.
 */

const FilterPopover: React.FC<FilterPopoverProps> = ({
  open,
  onClose,
  column,
  searchText,
  onSearchTextChange,
  selectedValues,
  onToggleOption,
  onSaveMultiSelect,
  onSelectSingle,
  singleSelectedValue,
  onDateSelect,
  onNumberSelect,
  textValue,
  onTextChange,
  anchorOrigin,
}) => {
  // Local min/max state for the NUMBER range filter, seeded from any existing
  // [min, max] value. Hooks must run before the early return below.
  const [minValue, setMinValue] = useState<string>(selectedValues?.[0] ?? "");
  const [maxValue, setMaxValue] = useState<string>(selectedValues?.[1] ?? "");

  // Reseed the local min/max only when the target column changes, so typing
  // isn't clobbered mid-edit. selectedValues is intentionally excluded.
  useEffect(() => {
    if (column?.filterType === FilterType.NUMBER) {
      setMinValue(selectedValues?.[0] ?? "");
      setMaxValue(selectedValues?.[1] ?? "");
    }
  }, [column?.key]);

  if (!column) return null;
  // Use the explicit singleSelectedValue if provided
  const selectedValue = singleSelectedValue || "";

  const renderNumberRange = () => {
    const trimmedMin = minValue.trim();
    const trimmedMax = maxValue.trim();
    return (
      <div className="pt-0">
        <div className="flex flex-row items-center gap-2">
          <Input
            id="filter-popover-number-min"
            aria-label="Min"
            type="number"
            placeholder="Min"
            value={minValue}
            onChange={e => setMinValue(e.target.value)}
          />
          <span className="text-ds-muted">–</span>
          <Input
            id="filter-popover-number-max"
            aria-label="Max"
            type="number"
            placeholder="Max"
            value={maxValue}
            onChange={e => setMaxValue(e.target.value)}
          />
        </div>
        <div className="flex justify-end pt-2">
          <Button
            size="sm"
            disabled={!trimmedMin && !trimmedMax}
            onClick={() => onNumberSelect?.(column.key as string, [trimmedMin, trimmedMax])}
          >
            Apply
          </Button>
        </div>
      </div>
    );
  };

  const renderNoOptions = () => {
    if (
      column?.filterOptions?.filter(option =>
        option?.label?.toLowerCase()?.includes(searchText.toLowerCase()),
      ).length === 0
    ) {
      return <div className="text-ds-muted font-medium text-center">No options</div>;
    }
    return null;
  };

  const renderSingleSelect = () => {
    return (
      <div className="max-h-72 overflow-y-auto">
        {renderNoOptions()}
        {column?.filterOptions
          .filter(option => option?.label?.toLowerCase()?.includes(searchText.toLowerCase()))
          .map(option => (
            <div
              key={option.value}
              className={`flex flex-row items-center cursor-pointer px-ds-3 py-ds-2 min-w-48 hover:bg-ds-sunken text-ds-ink ${selectedValue === option.value ? "bg-ds-sunken" : ""}`}
              onClick={() => onSelectSingle(column.key as string, option.value)}
            >
              <div>{option.label}</div>
            </div>
          ))}
      </div>
    );
  };

  const renderMultiSelect = () => {
    return (
      <>
        <div className="max-h-72 overflow-y-auto">
          {renderNoOptions()}
          {column?.filterOptions
            ?.filter(option => option?.label?.toLowerCase()?.includes(searchText.toLowerCase()))
            ?.map(option => (
              <div
                key={option.value}
                className={`flex flex-row items-center cursor-pointer px-ds-3 py-ds-2 min-w-48 hover:bg-ds-sunken text-ds-ink ${selectedValues.includes(option.value) ? "bg-ds-sunken" : ""}`}
                onClick={() => onToggleOption(option.value)}
              >
                <Checkbox
                  aria-label={option.label}
                  checked={selectedValues.includes(option.value)}
                />
                <div className="ml-ds-2">{option.label}</div>
              </div>
            ))}
        </div>
        <div className="flex justify-end pt-ds-2">
          <Button size="sm" onClick={onSaveMultiSelect}>
            Apply
          </Button>
        </div>
      </>
    );
  };

  const side = anchorOrigin?.vertical === "bottom" ? "bottom" : "right";

  return (
    <Popover
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      align="start"
      side={side}
      trigger={<span aria-hidden className="block h-0 w-0" />}
    >
      <div className="min-w-48">
        <div className="text-ds-muted font-medium pb-ds-2">{column?.header}</div>
        {(column?.filterType === FilterType.MULTISELECT ||
          column?.filterType === FilterType.SINGLESELECT) && (
          <div className="pb-ds-2">
            <Input
              id="filter-popover-search"
              aria-label="Search"
              placeholder="Search..."
              value={searchText}
              onChange={e => onSearchTextChange(e.target.value)}
            />
          </div>
        )}
        <div>
          {column.filterType === FilterType.MULTISELECT ? (
            renderMultiSelect()
          ) : column.filterType === FilterType.DATE ? (
            <DateFilterUI
              selectedValues={selectedValues}
              onApply={value => onDateSelect?.(column.key as string, value)}
            />
          ) : column.filterType === FilterType.NUMBER ? (
            renderNumberRange()
          ) : column.filterType === FilterType.TEXT ? (
            <div className="pt-ds-2">
              <Input
                id="filter-popover-text"
                aria-label={column.header}
                placeholder="Search..."
                value={textValue}
                onChange={e => onTextChange(e.target.value)}
              />
              <div className="flex justify-end pt-2">
                <Button size="sm" onClick={() => onSelectSingle(column.key as string, textValue)}>
                  Apply
                </Button>
              </div>
            </div>
          ) : (
            column.filterType === FilterType.SINGLESELECT && renderSingleSelect()
          )}
        </div>
      </div>
    </Popover>
  );
};

export default FilterPopover;
