import { Moon, Sun } from "lucide-react";

import { Button } from "./Button";
import { useColorMode } from "../lib/colorMode";

export interface ColorModeToggleProps {
  /** Names the button while the page is light (it switches to dark). Translate it where the app is. */
  switchToDarkLabel?: string;
  /** Names the button while the page is dark (it switches to light). */
  switchToLightLabel?: string;
  testId?: string;
}

/** One-tap light/dark switch. The icon shows what a tap will do: a moon in light, a sun in dark. */
export function ColorModeToggle({
  switchToDarkLabel = "Switch to dark mode",
  switchToLightLabel = "Switch to light mode",
  testId = "color-mode-toggle",
}: ColorModeToggleProps) {
  const { isDark, toggle } = useColorMode();
  return (
    <Button
      variant="ghost"
      iconOnly
      onClick={toggle}
      aria-label={isDark ? switchToLightLabel : switchToDarkLabel}
      aria-pressed={isDark}
      data-testid={testId}
      icon={isDark ? <Sun aria-hidden size={22} /> : <Moon aria-hidden size={22} />}
    />
  );
}
