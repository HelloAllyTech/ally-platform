import React, { useEffect, useRef } from "react";

import { AnimatePresence, motion } from "framer-motion";

import { Button } from "@ally-ui-mono/design-system";

interface DrawerProps {
  /** Closed when `false`. */
  open: boolean;
  title: string;
  onClose: () => void;
  /** Prefix for the test ids: `<prefix>` on the root, `<prefix>-overlay` on the backdrop. */
  testId: string;
  /** Colours for the header band; the cream default when omitted. */
  tone?: { bg: string; fg: string };
  /** A pop-up in the middle of the page instead of a drawer from the right. */
  centered?: boolean;
  children: React.ReactNode;
}

/**
 * The assistants login's one side drawer: slides in from the right over a dimmed page, closes on
 * Esc, the × button or a click outside, takes focus when it opens and gives it back to whatever
 * opened it.
 */
export const Drawer: React.FC<DrawerProps> = ({
  open,
  title,
  onClose,
  testId,
  tone,
  centered = false,
  children,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" data-testid={testId}>
          <motion.div
            className="absolute inset-0 bg-ds-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            data-testid={`${testId}-overlay`}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={
              centered
                ? "absolute inset-x-4 top-[10dvh] mx-auto flex max-h-[80dvh] max-w-md flex-col bg-ds-surface font-primary text-ds-ink shadow-2xl"
                : "absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-ds-surface font-primary text-ds-ink shadow-2xl"
            }
            initial={centered ? { opacity: 0, y: 16 } : { x: "100%" }}
            animate={centered ? { opacity: 1, y: 0 } : { x: 0 }}
            exit={centered ? { opacity: 0, y: 16 } : { x: "100%" }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
          >
            <div
              className={`flex items-center justify-between gap-4 px-6 py-5 ${
                tone ? "" : "border-b border-ds-line"
              }`}
              style={tone ? { background: tone.bg, color: tone.fg } : undefined}
            >
              <h2 className="font-secondary text-2xl font-semibold tracking-[-0.02em]">{title}</h2>
              <Button
                ref={closeRef}
                variant="ghost"
                iconOnly
                onClick={onClose}
                aria-label="Close"
                icon={
                  <span aria-hidden="true" className="ds-type-h2">
                    ×
                  </span>
                }
              />
            </div>
            <div className="flex-1 overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
