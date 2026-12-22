import { useEffect, type RefObject } from "react";

/**
 * A tab row that scrolls sideways (a phone, a tablet): keep the lit tab (`aria-current="page"`) on
 * screen when the page changes, so Settings › Strategy doesn't open with its own tab out of view.
 * Tabs behind an access check arrive a moment later, so the row is checked again when they do.
 * Only the row scrolls, never the page.
 */
export const useLitTabInView = (ref: RefObject<HTMLElement | null>, key: unknown): void => {
  useEffect(() => {
    const row = ref.current;
    if (!row) return undefined;
    const reveal = () => {
      if (row.scrollWidth <= row.clientWidth) return;
      const lit = row.querySelector<HTMLElement>('[aria-current="page"]');
      if (!lit) return;
      const box = row.getBoundingClientRect();
      const tab = lit.getBoundingClientRect();
      const margin = 16;
      if (tab.left < box.left) row.scrollLeft += tab.left - box.left - margin;
      else if (tab.right > box.right) row.scrollLeft += tab.right - box.right + margin;
    };
    reveal();
    if (typeof MutationObserver === "undefined") return undefined;
    const watch = new MutationObserver(reveal);
    watch.observe(row, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [ref, key]);
};
