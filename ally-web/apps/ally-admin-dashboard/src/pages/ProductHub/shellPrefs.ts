import { useCallback, useEffect, useState } from "react";

/**
 * Small per-person preferences for the Hub's shell (boards E and F), kept in this browser's
 * localStorage under the person's user id. Storage off (a private window): the value lasts until
 * the page reloads.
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
 * The left panel open or collapsed to its rail (board E). First visit: open (board K, owner 12-11).
 * Someone who collapses it keeps the rail on every Hub page (a saved `false`) until they open it
 * again. Desktop only: the phone drawer always starts closed.
 */
export const PANEL_PREF = "panel-open";

export const usePanelOpen = (userId: number | null): [boolean, (open: boolean) => void] => {
  const key = prefKey(PANEL_PREF, userId);
  // Only a saved `false` collapses it; nothing saved (or something unreadable) is open.
  const [open, setOpenState] = useState<boolean>(() => readPref<unknown>(key, true) !== false);
  // The signed-in person can arrive after the first render: read their own choice then.
  useEffect(() => setOpenState(readPref<unknown>(key, true) !== false), [key]);
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      writePref(key, next);
    },
    [key],
  );
  return [open, setOpen];
};

/**
 * 12-15 (owner): Needs you's rows in the panel start folded under their heading, which keeps the
 * total. A click opens them, and the choice is kept per person like the panel's own. They show
 * open anyway while one of their pages is the one on screen.
 */
export const NEEDS_OPEN_PREF = "needs-you-open";

export const useNeedsYouOpen = (userId: number | null): [boolean, (open: boolean) => void] => {
  const key = prefKey(NEEDS_OPEN_PREF, userId);
  // Only a saved `true` opens it; nothing saved is folded.
  const [open, setOpenState] = useState<boolean>(() => readPref<unknown>(key, false) === true);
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

/**
 * The open panel's width (board H §2): the person drags its right edge between 260 and 480px, and
 * it is kept like the open state, per person. 300px until they change it; a stored value out of
 * range (or not a number) is clamped or ignored.
 */
export const PANEL_WIDTH_PREF = "panel-width";
export const PANEL_WIDTH = { min: 260, max: 480, initial: 300, step: 20 } as const;

export const clampPanelWidth = (width: number) =>
  Math.round(Math.min(PANEL_WIDTH.max, Math.max(PANEL_WIDTH.min, width)));

const storedWidth = (key: string) => {
  const raw = readPref<unknown>(key, PANEL_WIDTH.initial);
  return typeof raw === "number" && Number.isFinite(raw)
    ? clampPanelWidth(raw)
    : PANEL_WIDTH.initial;
};

/** `setWidth(w)` saves; `setWidth(w, false)` only shows it (while the edge is being dragged). */
export const usePanelWidth = (
  userId: number | null,
): [number, (width: number, save?: boolean) => void] => {
  const key = prefKey(PANEL_WIDTH_PREF, userId);
  const [width, setWidthState] = useState<number>(() => storedWidth(key));
  useEffect(() => setWidthState(storedWidth(key)), [key]);
  const setWidth = useCallback(
    (next: number, save = true) => {
      const w = clampPanelWidth(next);
      setWidthState(w);
      if (save) writePref(key, w);
    },
    [key],
  );
  return [width, setWidth];
};
