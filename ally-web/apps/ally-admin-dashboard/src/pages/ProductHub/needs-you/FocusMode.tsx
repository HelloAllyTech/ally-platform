import React, { useCallback, useEffect, useState } from "react";

import { Outlet } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { focusModeCopy as c } from "../copy";

/** On <html>: styles.css then hides everything marked `data-focus-hide`. */
const FLAG = "data-hub-focus";

/**
 * Full screen for Decisions: the sidebar, the Hub's header, tabs and Recent chats go away, and the
 * browser goes full screen where it can (an iPhone can't: the page still fills the window). It
 * hides the chrome rather than laying a layer over it, so dialogs and toasts still sit on top. It
 * is a layout route, so it stays on from card to card page and ends on leaving Decisions.
 */
export const FocusMode: React.FC = () => {
  const [on, setOn] = useState(false);

  const enter = () => {
    setOn(true);
    // Refused or unsupported: the chrome is still hidden.
    void document.documentElement.requestFullscreen?.()?.catch(() => undefined);
  };
  const exit = useCallback(() => {
    setOn(false);
    if (document.fullscreenElement) void document.exitFullscreen?.()?.catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!on) return undefined;
    document.documentElement.setAttribute(FLAG, "");
    // In browser full screen, Escape belongs to the browser: follow it out.
    const changed = () => {
      if (!document.fullscreenElement) setOn(false);
    };
    // Escape in a dialog or a text box is theirs, not ours.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      exit();
    };
    document.addEventListener("fullscreenchange", changed);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      document.removeEventListener("keydown", key);
      document.documentElement.removeAttribute(FLAG);
    };
  }, [on, exit]);

  // Leaving Decisions while full screen: give the browser back too.
  useEffect(
    () => () => {
      if (document.documentElement.hasAttribute(FLAG) && document.fullscreenElement)
        void document.exitFullscreen?.()?.catch(() => undefined);
    },
    [],
  );

  return (
    <div className="flex h-full flex-col bg-background-secondary">
      {/* A phone has little chrome to hide, so no button there; the way out always shows. */}
      <div className={`flex shrink-0 justify-end px-4 pt-2 md:px-6 ${on ? "" : "max-md:hidden"}`}>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={on}
          title={on ? c.exitHint : undefined}
          onClick={on ? exit : enter}
          data-testid="decisions-full-screen"
        >
          {on ? c.exit : c.enter}
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </div>
    </div>
  );
};
