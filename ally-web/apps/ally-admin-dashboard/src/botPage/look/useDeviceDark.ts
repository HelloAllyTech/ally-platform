import { useEffect, useState } from "react";

const QUERY = "(prefers-color-scheme: dark)";

/** CP1: whether the device prefers dark, live, for a look set to "Follow the device". */
export function useDeviceDark(): boolean {
  const media = () =>
    // `?.matches`: a stubbed or partial matchMedia (tests, old embeds) can return nothing.
    typeof window !== "undefined" && window.matchMedia?.(QUERY)?.matches === true;
  const [dark, setDark] = useState(media);
  useEffect(() => {
    const list = typeof window !== "undefined" ? window.matchMedia?.(QUERY) : undefined;
    if (!list?.addEventListener) return undefined;
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    list.addEventListener("change", on);
    return () => list.removeEventListener("change", on);
  }, []);
  return dark;
}
