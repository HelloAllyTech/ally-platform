import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { cn } from "@utils";

import { ToggleButtonGroupProps } from "./types";

/**
 * Segmented single-select control (light selected pill on a neutral track).
 *
 * Built from design-system Buttons (selected = secondary, others = ghost) on a
 * sunken track. `equalWidth` makes the options share width equally (the group
 * still sizes to its content).
 */
const ToggleButtonGroup: FC<ToggleButtonGroupProps> = ({
  disabled,
  value,
  onValueChange,
  items,
  className,
  equalWidth,
}) => {
  return (
    <div
      role="group"
      className={cn(
        "inline-flex h-10 md:h-9 max-w-full items-stretch overflow-x-auto rounded-ds-control border border-ds-line bg-ds-sunken p-0.5",
        className,
      )}
    >
      {items.map(({ value: itemValue, label }) => {
        const isSelected = itemValue === value;
        return (
          <div
            key={itemValue}
            className={cn(
              "flex items-stretch [&>button]:w-full",
              equalWidth ? "min-w-0 flex-1" : "shrink-0",
            )}
          >
            <Button
              variant={isSelected ? "secondary" : "ghost"}
              size="sm"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => {
                if (!disabled && itemValue !== value) onValueChange(itemValue);
              }}
            >
              {label}
            </Button>
          </div>
        );
      })}
    </div>
  );
};

export default ToggleButtonGroup;
