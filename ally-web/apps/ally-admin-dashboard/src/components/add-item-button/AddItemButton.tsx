import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { Plus } from "@assets";

interface AddItemButtonProps {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

export const AddItemButton: FC<AddItemButtonProps> = ({
  onClick,
  label,
  disabled = false,
  className = "",
}) => (
  <div className={`w-fit ${className}`}>
    <Button variant="secondary" size="sm" onClick={onClick} disabled={disabled} icon={<Plus />}>
      {label}
    </Button>
  </div>
);
