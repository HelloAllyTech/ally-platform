import { useLayoutEffect } from "react";

import { storypotTheme, useColorMode } from "@ally-ui-mono/design-system";

/**
 * Gives the organisation area Storypot's own colours. Every screen here is still built from
 * the design system's components; this only re-points the colour tokens they read, on the
 * page itself so dialogs and menus (drawn outside the shell) match too. Leaving `/storypot`
 * takes the colours off again, so Ally's admin looks as it always does.
 */
export function useStorypotTheme(): void {
  const { isDark } = useColorMode();
  useLayoutEffect(() => {
    const colours: Record<string, string> = isDark ? storypotTheme.dark : storypotTheme.light;
    const style = document.documentElement.style;
    const names = Object.keys(colours).map(name => `--ds-${name}`);
    names.forEach((name, i) => style.setProperty(name, Object.values(colours)[i]));
    return () => names.forEach(name => style.removeProperty(name));
  }, [isDark]);
}
