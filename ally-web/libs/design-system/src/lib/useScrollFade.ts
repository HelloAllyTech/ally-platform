import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * For a row that scrolls sideways: says whether more is hidden at either end, and gives the mask
 * that fades that end out, so a clipped label reads as "scroll for more" and not as cut off.
 * Attach `ref` and `onScroll` to the scroller and spread `style` on it.
 */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
    setEdges(prev => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);
  // After every render (labels and counts change the width); it sets state only when the answer does.
  useEffect(update);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update]);

  const left = edges.start ? "transparent, black 24px" : "black, black 24px";
  const right = edges.end
    ? "black calc(100% - 24px), transparent"
    : "black calc(100% - 24px), black";
  const mask =
    edges.start || edges.end ? `linear-gradient(to right, ${left}, ${right})` : undefined;
  const style: CSSProperties | undefined = mask
    ? { WebkitMaskImage: mask, maskImage: mask }
    : undefined;
  return { ref, onScroll: update, style, hasMore: edges.start || edges.end };
}
