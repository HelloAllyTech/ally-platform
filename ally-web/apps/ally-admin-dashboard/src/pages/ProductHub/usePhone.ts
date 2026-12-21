import { useEffect, useState } from "react";

/** The Hub's phone width: below Tailwind's `md` (768px), as `max-md:` in its classes. */
export const PHONE_QUERY = "(max-width: 767px)";

const read = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(PHONE_QUERY).matches
    : false;

/**
 * True on a phone (12-18, owner: "design for a phone, not a narrow desktop"). For a control that is
 * a different control on a phone (the section menu in place of the tab row, a select in place of a
 * tab strip), not for sizes: those are `max-md:` classes. Follows the window as it resizes.
 */
export const usePhone = (): boolean => {
  const [phone, setPhone] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  return phone;
};
