import { FC, Fragment, useEffect, useRef, useState } from "react";

import { Button, Checkbox } from "@ally-ui-mono/design-system";
import { Close } from "@assets";
import { FilterListProps } from "@components/types";
import { en } from "@constants";
import { useClickOutside } from "@hooks";

export const FilterList: FC<FilterListProps> = ({
  isOpen,
  onClose,
  onApply,
  selectedFilters,
  options,
  sections,
}) => {
  const [selectedStatuses, setSelectedStatuses] = useState<Array<{ id: string; label: string }>>(
    [],
  );

  const containerRef = useRef<HTMLDivElement>(null);

  useClickOutside(containerRef, onClose);

  useEffect(() => {
    setSelectedStatuses(selectedFilters);
  }, [selectedFilters]);

  const handleStatusChange = (status: { id: string; label: string }) => {
    const updatedStatuses = selectedStatuses.some(selectedStatus => selectedStatus.id === status.id)
      ? selectedStatuses.filter(selectedStatus => selectedStatus.id !== status.id)
      : [...selectedStatuses, status];

    setSelectedStatuses(updatedStatuses);
  };

  if (!isOpen) return null;

  const onApplyFilters = () => {
    onApply(selectedStatuses);
  };

  // Single-group (legacy) callers pass `options`; multi-dimension callers
  // pass `sections`. Both render through the same checkbox-group markup.
  const filterSections = sections ?? [{ title: en.simulation.status, options: options ?? [] }];

  return (
    <div
      ref={containerRef}
      className="absolute top-0 z-50 left-[40px] bg-white rounded-lg border w-56 max-w-[calc(100vw-5rem)] animate-in fade-in-0 duration-200 px-[20px] py-[18px] font-primary"
      onClick={e => e.stopPropagation()}
    >
      <div className="absolute right-[16px] max-md:right-[4px] max-md:top-[4px]">
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          onClick={onClose}
          aria-label={en.common.close}
          icon={<Close />}
        />
      </div>
      <div className="space-y-3">
        {filterSections.map(section => (
          <Fragment key={section.title}>
            <div className="text-typography-600 font-regular text-base">{section.title}</div>
            <div className="space-y-3 border-b pb-2">
              {section.options.map(option => (
                <Checkbox
                  key={option.id}
                  label={option.label}
                  onCheckedChange={() => handleStatusChange(option)}
                  checked={selectedStatuses.some(status => status.id === option.id)}
                />
              ))}
            </div>
          </Fragment>
        ))}
        <div className="flex justify-end">
          <Button onClick={onApplyFilters}>{en.simulation.apply}</Button>
        </div>
      </div>
    </div>
  );
};
