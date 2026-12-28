import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { AccessFilterValue } from "@types";

interface AccessFilterProps {
  value: AccessFilterValue;
  onChange: (value: AccessFilterValue) => void;
}

export const AccessFilter: FC<AccessFilterProps> = ({ value, onChange }) => {
  const options: { value: AccessFilterValue; label: string }[] = [
    { value: AccessFilterValue.ALL, label: en.userManagement.all },
    { value: AccessFilterValue.ENABLED, label: en.userManagement.enabled },
    { value: AccessFilterValue.DISABLED, label: en.userManagement.disabled },
  ];

  return (
    <div
      role="group"
      aria-label={en.userManagement.filterByAccess}
      className="flex flex-shrink-0 items-center gap-ds-1"
    >
      {options.map(option => (
        <Button
          key={option.value}
          size="sm"
          variant={value === option.value ? "secondary" : "ghost"}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
};
