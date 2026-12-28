import { useEffect } from "react";

import {
  COLOR_MODE_STORAGE_KEY,
  initColorMode as initLibraryColorMode,
  useColorMode as useLibraryColorMode,
  type ColorMode,
} from "@ally-ui-mono/design-system";

export { COLOR_MODE_STORAGE_KEY, type ColorMode };

/**
 * The light/dark mode is the design system's (`html.dark` + `data-theme`, remembered per browser;
 * index.html reads the same key before the bundle loads so a dark reload never flashes white). The
 * admin still has Carbon components on screen, so they get Carbon's dark "Gray 100" zone too:
 * @carbon/styles emits every `--cds-*` token under this class, which re-themes the ones portalled to
 * <body> (modals, menus, tooltips). Drop it with the last Carbon component.
 */
const CARBON_DARK_CLASS = "cds--g100";

const syncCarbon = (mode: ColorMode) =>
  document.documentElement.classList.toggle(CARBON_DARK_CLASS, mode === "dark");

/** Brings the page in line with the remembered choice. Called once from main.tsx. */
export const initColorMode = () => {
  initLibraryColorMode();
  syncCarbon(document.documentElement.classList.contains("dark") ? "dark" : "light");
};

/** The admin app's light/dark mode, shared by every component that reads it. */
export const useColorMode = () => {
  const colorMode = useLibraryColorMode();
  // Any toggle (the library's or this app's) also moves Carbon's zone.
  useEffect(() => {
    syncCarbon(colorMode.mode);
  }, [colorMode.mode]);
  return colorMode;
};
