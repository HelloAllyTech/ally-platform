import { Button } from "@ally-ui-mono/design-system";

export interface SegmentedToggleOption<T extends string = string> {
  label: string;
  value: T;
}

interface SegmentedToggleProps<T extends string = string> {
  value: T;
  options: readonly SegmentedToggleOption<T>[];
  onChange: (value: T) => void;
  label?: string;
}

export const SegmentedToggle = <T extends string = string>({
  value,
  options,
  onChange,
  label = "Segmented toggle",
}: SegmentedToggleProps<T>) => (
  // One strip of library buttons: the selected segment is the filled one. The library's Tabs
  // would need panels and selects on mouse down, so the tab roles are set here instead.
  <div className="inline-flex items-stretch gap-1" role="tablist" aria-label={label}>
    {options.map(option => {
      const isSelected = option.value === value;
      return (
        <Button
          key={option.value}
          role="tab"
          aria-selected={isSelected}
          variant={isSelected ? "secondary" : "ghost"}
          size="sm"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      );
    })}
  </div>
);
