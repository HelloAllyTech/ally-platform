import { type ReactNode, type RefObject, useEffect, useRef } from "react";

import { X } from "lucide-react";
import { createPortal } from "react-dom";

import { Button } from "@ally-ui-mono/design-system";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Moves focus into `container` while `active`, keeps Tab inside it, closes on Esc,
 * and gives focus back to whatever opened it. Used by every sheet and popover.
 */
export const useFocusTrap = (
  container: RefObject<HTMLElement | null>,
  active: boolean,
  onClose: () => void,
  { trap = true, initial }: { trap?: boolean; initial?: RefObject<HTMLElement | null> } = {},
) => {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    const el = container.current;
    const target =
      initial?.current ??
      el?.querySelector<HTMLElement>("[data-autofocus]") ??
      el?.querySelector<HTMLElement>(FOCUSABLE) ??
      el;
    target?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
        return undefined;
      }
      if (!trap || e.key !== "Tab" || !el) return undefined;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        i => i.offsetParent !== null || i === document.activeElement,
      );
      if (items.length === 0) return undefined;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      // Return focus only if it's still somewhere sensible to return from.
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [active, container, trap, initial]);
};

/**
 * A modal sheet: full height from the side (Contents on narrow screens) or from
 * the bottom (Aa on phones). Body scroll is locked while open.
 */
export const Sheet = ({
  open,
  onClose,
  label,
  side,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  side: "left" | "right" | "bottom";
  closeLabel: string;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, open, onClose);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  // Portalled to the theme island's root, so the sheet sits above the sticky bars
  // (whose stacking contexts would otherwise trap it) and keeps the reader tokens.
  const host = document.querySelector<HTMLElement>(".book") ?? document.body;
  return createPortal(
    <div className="book-sheet" data-side={side}>
      <div className="book-sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className="book-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
      >
        <div className="book-sheet__head">
          {side === "bottom" && <span className="book-sheet__grip" aria-hidden="true" />}
          <h2 className="book-sheet__title">{label}</h2>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            icon={<X aria-hidden="true" size={20} />}
            onClick={onClose}
            aria-label={closeLabel}
          />
        </div>
        <div className="book-sheet__body">{children}</div>
      </div>
    </div>,
    host,
  );
};
