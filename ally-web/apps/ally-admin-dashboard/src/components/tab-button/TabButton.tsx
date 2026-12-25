import { FC } from "react";

import { Button } from "@ally-ui-mono/design-system";

import { TabButtonProps } from "./types";

const TabButton: FC<TabButtonProps> = ({ label, isActive, onClick }) => (
  <Button
    variant={isActive ? "secondary" : "ghost"}
    size="sm"
    aria-pressed={isActive}
    onClick={onClick}
  >
    {label}
  </Button>
);

export default TabButton;
