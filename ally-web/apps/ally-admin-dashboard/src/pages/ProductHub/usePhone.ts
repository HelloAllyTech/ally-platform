import { useEffect, useState } from "react";

/** The Hub's phone width: below Tailwind's `md` (768px), as `max-md:` in its classes. */
export const PHONE_QUERY = "(max-width: 767px)";

/** Where the Bugs list has its own column beside the page: Tailwind's `lg` and up. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

const read = (query: string) =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(query).matches
    : false;

/** Whether a media query matches, following the window as it resizes. */
export const useMedia = (query: string): boolean => {
  const [on, setOn] = useState(() => read(query));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(query);
    const onChange = () => setOn(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return on;
};

/**
 * True on a phone (12-18, owner: "design for a phone, not a narrow desktop"). For a control that is
 * a different control on a phone (the section menu in place of the tab row, a select in place of a
 * tab strip), not for sizes: those are `max-md:` classes. Follows the window as it resizes.
 */
export const usePhone = (): boolean => useMedia(PHONE_QUERY);
