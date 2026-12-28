import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Button, Checkbox } from "@ally-ui-mono/design-system";
import { Trash } from "@assets";
import { GenericFilterDropdownProps, RequestFilterOption } from "@components/types";
import { KeyboardKeys, en } from "@constants";

const listWidth = 200;

export function FilterDropdown<T extends Record<string, any>>({
  isOpen,
  onClose,
  sections,
  onApplyFilters,
  anchorRect,
  currentFilters,
}: GenericFilterDropdownProps<T>) {
  const [viewSubList, setViewSubList] = useState<keyof T | null>(null);
  // Measured after render so the phone sheet can open just below the section list, not over it.
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Initialize with correct type
  const [selectedFilters, setSelectedFilters] = useState<Record<keyof T, Record<string, boolean>>>(
    {} as any,
  );

  // Initialize count map
  const selectedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    sections.forEach(section => {
      const sectionFilters = selectedFilters[section.id];
      counts[section.id as string] = sectionFilters
        ? Object.values(sectionFilters).filter(Boolean).length
        : 0;
    });
    return counts;
  }, [selectedFilters, sections]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === KeyboardKeys.ESCAPE) onClose();
    };
    if (isOpen) {
      window.addEventListener(KeyboardKeys.KEYDOWN, onKey);
    }
    return () => {
      if (isOpen) {
        window.removeEventListener(KeyboardKeys.KEYDOWN, onKey);
      }
    };
  }, [isOpen, onClose]);

  // Reset internal state when isOpen opens or currentFilters change
  useEffect(() => {
    if (!sections.length) return;

    const newSelectedFilters: any = {};

    sections.forEach(section => {
      // currentFilters[section.id] should be string[]
      const currentSectionFilters = (currentFilters[section.id] as unknown as string[]) || [];

      const selectionMap: Record<string, boolean> = {};
      // Ensure specific options are marked
      currentSectionFilters.forEach(val => {
        selectionMap[val] = true;
      });

      newSelectedFilters[section.id] = selectionMap;
    });

    setSelectedFilters(newSelectedFilters);
  }, [currentFilters, sections, isOpen]); // Added isOpen to reset on open

  useLayoutEffect(() => {
    if (!listRef.current || !panelRef.current) return;
    const listTop = anchorRect ? anchorRect.bottom + 8 : 100;
    panelRef.current.style.setProperty(
      "--filter-sheet-top",
      `${listTop + listRef.current.offsetHeight + 8}px`,
    );
  });

  if (!isOpen) return null;

  const handleClose = () => {
    setViewSubList(null);
    onClose();
  };

  const handleApplyFilters = () => {
    const result: any = {};

    sections.forEach(section => {
      const sectionSelection = selectedFilters[section.id] || {};
      const selectedValues = Object.keys(sectionSelection).filter(key => sectionSelection[key]);
      result[section.id] = selectedValues;
    });

    onApplyFilters(result as T);
    handleClose(); // Close after apply? Original did.
  };

  const updateSelectedFilters = (sectionId: keyof T, itemValue: string, checked: boolean) => {
    setSelectedFilters(prev => ({
      ...prev,
      [sectionId]: {
        ...(prev[sectionId] || {}),
        [itemValue]: checked,
      },
    }));
  };

  const clearFilterSection = (sectionId: keyof T) => {
    setSelectedFilters(prev => ({
      ...prev,
      [sectionId]: {},
    }));
  };

  const top = anchorRect ? anchorRect.bottom + 8 : 100;
  const left = anchorRect ? anchorRect.left : 100;

  const renderSelectablePanel = (sectionId: keyof T) => {
    const section = sections.find(s => s.id === sectionId);
    if (!section) return null;

    const selected = selectedFilters[sectionId] || {};

    return (
      <>
        <div className="flex items-center justify-between mb-3">
          <div className="text-typography-600 text-base">{section.label}</div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Clear"
            title="Clear"
            onClick={() => clearFilterSection(sectionId)}
            icon={<Trash />}
          />
        </div>
        <div className="max-h-64 overflow-auto pr-2">
          {section.options.map((option: RequestFilterOption) => (
            <div key={option.value} className="px-1 py-2">
              <Checkbox
                label={section.renderOption ? section.renderOption(option) : option.label}
                checked={!!selected[option.value]}
                onCheckedChange={checked => updateSelectedFilters(sectionId, option.value, checked)}
              />
            </div>
          ))}
          {section.options.length === 0 && (
            <div className="p-4 text-center text-sm text-gray-500 italic">
              {en.common.noOptionsAvailable}
            </div>
          )}
        </div>
      </>
    );
  };

  const renderRightPanel = () => {
    if (!viewSubList) return null;

    const children = renderSelectablePanel(viewSubList);
    if (!children) return null; // Should not happen if viewSubList is set correctly

    return (
      <div
        ref={panelRef}
        // On a phone there is no room beside the section list, so the options open below it,
        // full width, down to the bottom of the screen (the !important beats the inline position).
        className="fixed z-[9999] min-w-[220px] max-sm:min-w-0 max-sm:!left-4 max-sm:right-4 max-sm:!top-[var(--filter-sheet-top)] max-sm:bottom-4 max-sm:overflow-y-auto bg-white border border-border-light shadow-lg rounded-lg p-4"
        style={{ top, left: anchorRect ? anchorRect.left + listWidth + 10 : left + listWidth + 20 }}
      >
        {children}
        <div className="border-t mt-3 pt-3 flex justify-end">
          <Button onClick={handleApplyFilters}>{en.common.apply}</Button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="fixed inset-0 z-[9998]" onClick={handleClose} />
      <div
        ref={listRef}
        className={`fixed z-[9999] w-[${listWidth}px] max-sm:!left-4 bg-white border border-border-light shadow-lg rounded-lg`}
        style={{ top, left }}
      >
        {sections.map(section => {
          const isActive = viewSubList === section.id;
          const count = selectedCounts[section.id as string] ?? 0;
          return (
            <div
              key={section.id as string}
              className="m-2 flex flex-col"
              style={{ width: listWidth - 20 }}
            >
              <Button
                variant={isActive ? "secondary" : "ghost"}
                onClick={() => setViewSubList(section.id)}
                aria-pressed={isActive}
              >
                <span className="flex w-full items-center justify-between gap-ds-2">
                  <span>{section.label}</span>
                  {count > 0 && <span className="text-ds-accent">{count}</span>}
                </span>
              </Button>
            </div>
          );
        })}
      </div>
      {renderRightPanel()}
    </div>
  );
}
