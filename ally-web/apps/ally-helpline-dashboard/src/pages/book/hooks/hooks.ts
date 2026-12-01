import { useEffect, useRef, useState } from "react";

/** `matchMedia` as state; false where matchMedia doesn't exist (tests, old browsers). */
export const useMediaQuery = (query: string): boolean => {
  // Guarded: matchMedia is missing in some test DOMs, and mocks may return nothing.
  const read = (): MediaQueryList | undefined =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? (window.matchMedia(query) ?? undefined)
      : undefined;
  const [matches, setMatches] = useState(() => !!read()?.matches);
  useEffect(() => {
    const mql = read();
    if (!mql) return undefined;
    const on = () => setMatches(!!mql.matches);
    on();
    mql.addEventListener?.("change", on);
    return () => mql.removeEventListener?.("change", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return matches;
};

export const usePrefersDark = () => useMediaQuery("(prefers-color-scheme: dark)");
export const usePrefersReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");
/** Wide enough for the Contents pane beside the text (PLAN §9.3: ≥ 1100px). */
export const useIsWide = () => useMediaQuery("(min-width: 1100px)");
/** Phone layout: bottom bar, sheets (PLAN §9.3: ≤ 700px). */
export const useIsPhone = () => useMediaQuery("(max-width: 700px)");

/** The value, once it has stopped changing for `delay` ms (search: 250 ms, PLAN §9.9). */
export const useDebouncedValue = <T>(value: T, delay: number): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
};

/**
 * How far through `el` the reader has scrolled, 0–1: 0 when its top reaches the
 * top of the viewport, 1 when its bottom reaches the bottom.
 */
export const scrollFraction = (el: HTMLElement): number => {
  const rect = el.getBoundingClientRect();
  const total = rect.height - window.innerHeight;
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, -rect.top / total));
};

export const useScrollProgress = (
  ref: React.RefObject<HTMLElement | null>,
  key: unknown,
): number => {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (ref.current) setProgress(scrollFraction(ref.current));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, key]);
  return progress;
};

/** "down" after the reader scrolls down a little, "up" after they scroll back. */
export const useScrollDirection = (threshold = 8): "up" | "down" => {
  const [dir, setDir] = useState<"up" | "down">("up");
  const last = useRef(0);
  useEffect(() => {
    last.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last.current) < threshold) return undefined;
      setDir(y > last.current && y > 64 ? "down" : "up");
      last.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [threshold]);
  return dir;
};

/** Is the element (e.g. the end of the chapter) on screen? */
export const useInView = (ref: React.RefObject<Element | null>, key: unknown): boolean => {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    setInView(false);
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => setInView(e.isIntersecting));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, key]);
  return inView;
};

/** Milliseconds the page has been visible since `key` last changed. Ticks every second. */
export const useVisibleDwell = (key: unknown): number => {
  const [dwell, setDwell] = useState(0);
  useEffect(() => {
    setDwell(0);
    let acc = 0;
    let since = document.visibilityState === "visible" ? Date.now() : null;
    const tick = () => setDwell(acc + (since ? Date.now() - since : 0));
    const onVis = () => {
      if (document.visibilityState === "visible") since = Date.now();
      else if (since) {
        acc += Date.now() - since;
        since = null;
      }
      tick();
    };
    const t = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [key]);
  return dwell;
};
