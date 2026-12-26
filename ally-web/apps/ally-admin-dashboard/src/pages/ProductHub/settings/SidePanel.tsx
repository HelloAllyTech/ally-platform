import React, { useEffect, useRef } from "react";

import { Button } from "@ally-ui-mono/design-system";

import { decisionRulesCopy as c, peopleCopy } from "../copy";
import { usePhone } from "../usePhone";

/**
 * The page's side panel: Escape, Close or a click outside it closes it. With edits not saved yet
 * (`held`), only its own buttons do.
 */
export const SidePanel: React.FC<{
  title: string;
  onClose: () => void;
  wide?: boolean;
  held?: boolean;
  /** Buttons that stay in sight at the bottom, in place of Close (on a phone, Back is at the top). */
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, onClose, wide, held, footer, children }) => {
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = held ? () => undefined : onClose;
  }, [onClose, held]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    const away = (e: MouseEvent) => {
      const t = e.target as Element;
      // A select's list is drawn in a portal outside the panel; picking from it is not "away".
      if (t.closest?.("[data-radix-popper-content-wrapper], [role=listbox]")) return;
      if (!box.current?.contains(t)) close.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", away);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", away);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`flex h-full max-w-full flex-col bg-white outline-none ${
          wide ? "w-[520px] max-md:w-full" : "w-[440px]"
        }`}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6 max-md:px-4">
          {footer && phone && (
            <div className="-ml-3">
              <Button variant="ghost" size="sm" onClick={onClose}>
                {peopleCopy.back}
              </Button>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 min-w-0 text-lg font-semibold">{title}</h2>
            {!footer && (
              <Button variant="ghost" size="sm" onClick={onClose}>
                {c.panel.close}
              </Button>
            )}
          </div>
          <div className="grid content-start gap-4">{children}</div>
        </div>
        {footer && (
          <div className="flex gap-2 border-0 border-t border-solid border-border-light px-6 py-4 max-md:px-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
