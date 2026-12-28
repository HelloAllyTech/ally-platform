import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { WandStars } from "@assets";

interface AutofillButtonProps {
  onClick: () => void;
  isLoading: boolean;
  label: string;
  disabled?: boolean;
}

export const AutofillButton: FC<AutofillButtonProps> = ({
  onClick,
  isLoading,
  label,
  disabled = false,
}) => (
  <Button
    variant="secondary"
    size="sm"
    onClick={onClick}
    loading={isLoading}
    disabled={disabled}
    icon={<WandStars />}
  >
    {label}
  </Button>
);
