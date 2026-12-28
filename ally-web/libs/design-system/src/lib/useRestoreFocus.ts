import { useRef } from "react";

/**
 * For an overlay opened by a controlled `open` prop (so Radix has no trigger to give focus back
 * to): remembers what had focus when it opened, and returns a handler for the content's
 * `onCloseAutoFocus` that puts focus back there, so keyboard users keep their place.
 */
export function useRestoreFocus(open: boolean): (event: Event) => void {
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = open;
  return event => {
    const el = opener.current;
    if (el && el.isConnected && el !== document.body) {
      event.preventDefault();
      el.focus();
    }
  };
}
