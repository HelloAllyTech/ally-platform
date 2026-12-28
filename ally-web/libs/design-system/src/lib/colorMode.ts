import { useCallback, useSyncExternalStore } from "react";

export type ColorMode = "light" | "dark";

/** Where the choice is remembered, per browser. */
export const COLOR_MODE_STORAGE_KEY = "ally-color-mode";
/** Keys an older app wrote the choice under; read when the shared key holds nothing yet. */
const LEGACY_STORAGE_KEYS = ["ally-admin-color-mode"];

/** Class that briefly cross-fades colours while the mode flips; an app styles it if it wants the fade. */
export const COLOR_MODE_TRANSITION_CLASS = "color-mode-transition";
const TRANSITION_MS = 250;

const listeners = new Set<() => void>();
let transitionTimer: ReturnType<typeof setTimeout> | undefined;

/** Storage can throw (private window, blocked site data); it must never break the page. */
const readStored = (): ColorMode => {
  try {
    const keys = [COLOR_MODE_STORAGE_KEY, ...LEGACY_STORAGE_KEYS];
    for (const key of keys) {
      const value = localStorage.getItem(key);
      if (value === "dark" || value === "light") return value;
    }
  } catch {
    // fall through to light
  }
  return "light";
};

const writeStored = (mode: ColorMode) => {
  try {
    localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore: the switch still works for this visit
  }
};

const applyToDocument = (mode: ColorMode) => {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.setAttribute("data-theme", mode);
  // Native form controls, scrollbars and autofill follow this.
  root.style.colorScheme = mode;
};

const getSnapshot = (): ColorMode =>
  document.documentElement.getAttribute("data-theme") === "dark" ||
  document.documentElement.classList.contains("dark")
    ? "dark"
    : "light";

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Sets the mode for the whole page and remembers it in this browser. */
export function setColorMode(mode: ColorMode) {
  const root = document.documentElement;
  root.classList.add(COLOR_MODE_TRANSITION_CLASS);
  clearTimeout(transitionTimer);
  transitionTimer = setTimeout(
    () => root.classList.remove(COLOR_MODE_TRANSITION_CLASS),
    TRANSITION_MS,
  );
  applyToDocument(mode);
  writeStored(mode);
  listeners.forEach(listener => listener());
}

/**
 * Brings the page in line with the remembered choice. Call it once before the app renders; a tiny
 * inline script in index.html normally got there first (so a dark reload never flashes white) and
 * this covers anything it missed. First-time visitors get light: the device setting is not followed.
 */
export function initColorMode() {
  applyToDocument(readStored());
  listeners.forEach(listener => listener());
}

/** The page's light/dark mode, shared by everything that reads it. */
export function useColorMode() {
  const mode = useSyncExternalStore(subscribe, getSnapshot, () => "light" as ColorMode);
  const toggle = useCallback(() => setColorMode(getSnapshot() === "dark" ? "light" : "dark"), []);
  return { mode, isDark: mode === "dark", toggle, setMode: setColorMode };
}
