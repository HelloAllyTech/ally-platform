import React, { useEffect, useRef } from "react";

import { Link } from "react-router-dom";

import { hubCopy } from "./copy";
import { useToolLinks, withToolGate } from "./HubTools";
import { HubUpdatesBell } from "./HubUpdatesBell";
import { RecentChats } from "./RecentChats";

const p = hubCopy.panel;

/**
 * The phone drawer (canvas: MenuMobile): 320px from the left over a dimmed page, with a
 * "Product Hub ×" row. 12-15: the Hub's sections are tabs on every screen now, so the drawer holds
 * what the wide screen's right rail does, Recent chats, and the Tools (board K §4). A tap outside,
 * Escape or following a link closes it.
 */
export const HubDrawer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Revamp R1: every tool, as in the page top's Tools menu (Updates is one, so the bell stays up here).
  const tools = useToolLinks();
  const t = hubCopy.header;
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
        <div className="flex h-12 shrink-0 items-center gap-2 border-0 border-b border-solid border-border-light pl-[18px] pr-2">
          <span className="flex-1 text-sm font-semibold text-typography-900">{p.label}</span>
          <HubUpdatesBell place="panel" onNavigate={onClose} />
          <button
            ref={closeRef}
            type="button"
            aria-label={p.closeMenu}
            onClick={onClose}
            className="flex size-10 cursor-pointer items-center justify-center border-0 bg-transparent text-typography-900"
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
        <div className="flex min-h-0 flex-1 flex-col">
          <RecentChats onNavigate={onClose} className="border-t-0" />
        </div>
        {tools.length > 0 && (
          <nav
            aria-label={t.tools}
            data-testid="hub-drawer-tools"
            className="shrink-0 border-0 border-t border-solid border-border-light px-[18px] pb-3 pt-2.5"
          >
            <p className="m-0 text-xs font-semibold text-typography-700">{t.tools}</p>
            <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 p-0">
              {tools.map(link =>
                withToolGate(
                  link,
                  <li key={link.key}>
                    <Link
                      to={link.to}
                      onClick={onClose}
                      className="inline-flex min-h-9 items-center text-sm text-typography-900 no-underline hover:underline"
                    >
                      {link.label}
                      {link.leaves && (
                        <span aria-hidden className="ml-1 text-typography-700">
                          ↗
                        </span>
                      )}
                    </Link>
                  </li>,
                ),
              )}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
};
