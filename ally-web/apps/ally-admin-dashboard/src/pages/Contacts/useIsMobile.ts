import { useEffect, useState } from "react";

/** Tailwind's `md` breakpoint: below it the admin console is in its phone layout. */
const QUERY = "(max-width: 767px)";

const read = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(QUERY).matches
    : false;

/**
 * True on a phone-width screen. For the few things CSS can't switch, such as a Carbon input's
 * `size` prop (a taller, finger-sized field on mobile). Layout itself should use `md:` classes.
 */
export const useIsMobile = (): boolean => {
  const [isMobile, setIsMobile] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia(QUERY);
    const onChange = () => setIsMobile(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return isMobile;
};
