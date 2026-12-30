import { COLOR_MODE_STORAGE_KEY, initColorMode, useColorMode } from "@ally-ui-mono/design-system";

/**
 * The admin's light/dark mode is the design system's (`html.dark` + `data-theme`, remembered per
 * browser; index.html reads the same key before the bundle loads so a dark reload never flashes
 * white). This module only keeps the old import path alive: no legacy component is drawn in the
 * admin any more, so there is no legacy theme zone to keep in step.
 */
export { COLOR_MODE_STORAGE_KEY, initColorMode, useColorMode };
