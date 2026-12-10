import { useCallback, useEffect, useState } from "react";

/**
 * Small per-person preferences for the Hub's shell (boards E and F), kept in this browser's
 * localStorage under the person's user id, beside the Roadmap list's kind and filters
 * (`roadmap/listModel.ts`). Storage off (a private window): the value lasts until the page reloads.
 */
export const prefKey = (name: string, userId: number | null) =>
  `product-hub-${name}:${userId ?? "anon"}`;

export const readPref = <T>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

export const writePref = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage off: kept in memory by the hook that called.
  }
};

/**
 * The left panel open or collapsed to its rail (board E). First visit: collapsed. Someone who
 * opens it keeps it open on every Hub page until they close it.
 */
export const PANEL_PREF = "panel-open";

export const usePanelOpen = (userId: number | null): [boolean, (open: boolean) => void] => {
  const key = prefKey(PANEL_PREF, userId);
  const [open, setOpenState] = useState<boolean>(() => readPref<unknown>(key, false) === true);
  // The signed-in person can arrive after the first render: read their own choice then.
  useEffect(() => setOpenState(readPref<unknown>(key, false) === true), [key]);
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      writePref(key, next);
    },
    [key],
  );
  return [open, setOpen];
};
