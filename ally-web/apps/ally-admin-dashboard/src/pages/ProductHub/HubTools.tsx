import React, { useEffect, useId, useRef, useState } from "react";

import { ChevronDown } from "@carbon/icons-react";
import { Link } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { hasFeature, hasPermissions } from "@utils";

import { hubCopy } from "./copy";

const c = hubCopy.header;

/**
 * The old Roadmap's tools the person can open today, for the Tools menu during the transition.
 * User Interviews, Bugs, the Product Manual and Strategy are not among them: they are in the Hub's own
 * panel (chunks 10e, 10l, 10j).
 */
export const hubToolLinks = (
  permissions: string[],
  features: string[],
): { key: string; label: string; to: string }[] => {
  const roadmap =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);
  if (!roadmap) return [];
  const t = hubCopy.tools;
  // Strategy is in the Hub's own panel since 11 Dec; the old Roadmap still has it under its tabs.
  return [{ key: "roadmap", label: t.oldRoadmap, to: ROUTES.ROADMAP }];
};

/** A small menu button: Escape and a click outside close it, and focus goes back to the button. */
export const ToolsMenu: React.FC<{ links: ReturnType<typeof hubToolLinks> }> = ({ links }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        title={c.toolsHint}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(v => !v)}
        className="inline-flex h-9 items-center gap-1 border border-solid border-border-medium bg-white px-3 text-sm text-typography-900 hover:bg-background-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
      >
        {c.tools}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={c.tools}
          className="fixed right-4 z-20 mt-1 min-w-[200px] border border-border-light bg-white py-1 text-sm text-typography-900 shadow-lg"
        >
          <li role="none" className="px-4 pb-1.5 pt-2 text-xs text-typography-700">
            {c.toolsLeave}
          </li>
          {links.map(link => (
            <li key={link.key} role="none">
              <Link
                role="menuitem"
                to={link.to}
                onClick={() => setOpen(false)}
                className="block px-4 py-2.5 text-typography-900 no-underline hover:bg-gray-100"
              >
                {link.label}
                <span aria-hidden className="ml-1 text-typography-700">
                  ↗
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
