import React, { useEffect, useRef } from "react";

import { decisionRulesCopy as c } from "../copy";
import { Button } from "../HubButton";

/** The page's side panel: Escape, Close or a click outside it closes it. */
export const SidePanel: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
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
        className="flex h-full w-[440px] max-w-full flex-col gap-4 overflow-y-auto bg-white p-6 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 min-w-0 text-lg font-semibold">{title}</h2>
          <Button kind="ghost" size="sm" onClick={onClose}>
            {c.panel.close}
          </Button>
        </div>
        <div className="grid content-start gap-4">{children}</div>
      </div>
    </div>
  );
};
