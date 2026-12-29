import { COLOR_MODE_STORAGE_KEY, setColorMode, useColorMode } from "@ally-ui-mono/design-system";

const picked = (): boolean => {
  try {
    const value = localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    return value === "dark" || value === "light";
  } catch {
    return false;
  }
};

/**
 * The visitor's own light/dark pick on the bot page. `visitorMode` is undefined until they have
 * chosen: the owner's look decides until then. `toggle` flips what they see right now (the owner's
 * look included), so a first tap on a page that was dark goes light, not "dark again".
 */
export function useVisitorMode(ownerSeesDark: boolean) {
  const { mode } = useColorMode();
  const visitorMode = picked() ? mode : undefined;
  const showingDark = visitorMode ? visitorMode === "dark" : ownerSeesDark;
  return {
    /** The design system's mode right now: what its tokens are drawing. */
    mode,
    visitorMode,
    showingDark,
    toggle: () => setColorMode(showingDark ? "light" : "dark"),
  };
}
