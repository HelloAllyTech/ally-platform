import React, { useEffect, useRef } from "react";

import { hubCopy } from "./copy";
import { HubSections } from "./HubTabs";
import { HubUpdatesBell } from "./HubUpdatesBell";
import { RecentChats } from "./RecentChats";

const p = hubCopy.panel;

/**
 * The phone drawer (canvas: MenuMobile): 320px from the left over a dimmed page, with a
 * "Product Hub ×" row. 12-18: on a phone the Hub's sections live here (the tab row is gone there),
 * then what the wide screen's right rail holds: Recent chats. The tools are Settings tabs since 12-15. A tap outside,
 * Escape or following a link closes it.
 */
export const HubDrawer: React.FC<{ onClose: () => void; needsYouCount?: number }> = ({
  onClose,
  needsYouCount = 0,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 md:hidden" data-testid="hub-drawer">
      <button
        type="button"
        aria-label={p.closeMenu}
        onClick={onClose}
        className="absolute inset-0 border-0 bg-black/50"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={p.label}
        className="absolute inset-y-0 left-0 flex w-[320px] max-w-[85vw] flex-col bg-white shadow-[2px_0_12px_rgba(0,0,0,0.25)]"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-0 border-b border-solid border-border-light pl-[18px] pr-2">
          <span className="flex-1 text-base font-semibold text-typography-900">{p.label}</span>
          <HubUpdatesBell place="panel" onNavigate={onClose} />
          <button
            ref={closeRef}
            type="button"
            aria-label={p.closeMenu}
            onClick={onClose}
            className="flex size-11 cursor-pointer items-center justify-center border-0 bg-transparent text-typography-900"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <HubSections needsYouCount={needsYouCount} onNavigate={onClose} />
        <div className="flex min-h-0 flex-1 flex-col">
          <RecentChats onNavigate={onClose} className="border-t-0" />
        </div>
      </div>
    </div>
  );
};
