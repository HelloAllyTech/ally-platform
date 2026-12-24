import React from "react";

import { Moon, Sun } from "@icons";

import { Button } from "@ally-ui-mono/design-system";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { useColorMode } from "@hooks/useColorMode";

/**
 * One-tap light/dark switch in the primary sidebar, beside the idea-capture mic. The icon shows what a
 * tap will do: a moon in light mode, a sun in dark mode.
 */
export const ColorModeToggle: React.FC = () => {
  const { isDark, toggle } = useColorMode();
  const label = isDark ? en.colorMode.switchToLight : en.colorMode.switchToDark;

  return (
    <Tooltip label={label} align="right">
      <Button
        variant="ghost"
        iconOnly
        onClick={toggle}
        aria-label={label}
        aria-pressed={isDark}
        data-testid="color-mode-toggle"
        icon={
          isDark ? (
            <Sun size={22} aria-hidden="true" data-testid="color-mode-icon-sun" />
          ) : (
            <Moon size={22} aria-hidden="true" data-testid="color-mode-icon-moon" />
          )
        }
      />
    </Tooltip>
  );
};

export default ColorModeToggle;
