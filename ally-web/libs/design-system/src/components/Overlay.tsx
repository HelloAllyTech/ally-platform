import type { ReactNode } from "react";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cx } from "../lib/cx";
import { useRestoreFocus } from "../lib/useRestoreFocus";

export interface OverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Buttons, right-aligned. Put the primary action last. */
  footer?: ReactNode;
  /** Width: sm for confirmations, md (default) for short forms, lg for wide content. */
  size?: "sm" | "md" | "lg";
  /** Name of the close button for screen readers; translate it where the app is. Default "Close". */
  closeLabel?: string;
}

const DIALOG_WIDTH = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-3xl" } as const;
// The panel's gap from the far edge is set on its width, not as a `md:max-w-*`: that would replace
// these limits from md up and open every panel almost full-width.
const PANEL_WIDTH = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-4xl" } as const;

const SCRIM =
  "fixed inset-0 z-40 bg-ds-immersive-bg opacity-60 data-[state=open]:animate-in data-[state=closed]:animate-out";
// On a phone the close button is the 44px touch target, tucked into the corner; the header leaves
// room for it.
const CLOSE =
  "absolute right-ds-3 top-ds-3 rounded-ds-sm p-ds-1 text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent max-md:right-ds-1 max-md:top-ds-1 max-md:inline-flex max-md:min-h-ds-control max-md:min-w-ds-control max-md:items-center max-md:justify-center";

function Shell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  panel,
  closeLabel = "Close",
}: OverlayProps & { panel: string }) {
  const restoreFocus = useRestoreFocus(open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={SCRIM} />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onCloseAutoFocus={restoreFocus}
          className={cx(
            "fixed z-50 flex flex-col border border-ds-line bg-ds-surface text-ds-ink shadow-ds-float",
            panel,
          )}
        >
          <div className="flex flex-col gap-ds-1 border-b border-ds-line p-ds-5 pr-ds-10 max-md:pr-ds-12">
            <DialogPrimitive.Title className="ds-type-h3">{title}</DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="ds-type-body-compact text-ds-muted">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <div className="flex-1 overflow-auto p-ds-5">{children}</div>
          {footer && (
            <div className="flex justify-end gap-ds-2 border-t border-ds-line p-ds-4">{footer}</div>
          )}
          <DialogPrimitive.Close aria-label={closeLabel} className={CLOSE}>
            <X aria-hidden className="h-4 w-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Centred dialog: for confirmations and short decisions that need an answer now. */
export function Dialog({ size = "md", ...props }: OverlayProps) {
  return (
    <Shell
      {...props}
      panel={`left-1/2 top-1/2 max-h-[85vh] w-[calc(100vw-2rem)] ${DIALOG_WIDTH[size]} -translate-x-1/2 -translate-y-1/2 rounded-ds-card`}
    />
  );
}

/**
 * Side panel: for editing something, or browsing a list, while keeping the page behind it in view.
 * It opens on the right; `side="left"` is for navigation (a tree or menu on a narrow screen).
 */
export function SidePanel({
  size = "md",
  side = "right",
  ...props
}: OverlayProps & { side?: "left" | "right" }) {
  return (
    <Shell
      {...props}
      panel={`inset-y-0 ${side === "left" ? "left-0" : "right-0"} w-full md:w-[calc(100vw-4rem)] ${PANEL_WIDTH[size]}`}
    />
  );
}

export interface FullScreenOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read out to screen readers; not drawn. */
  title: string;
  children?: ReactNode;
}

/**
 * Covers the whole screen with the content and nothing else: no title bar, padding or close
 * button, so the content draws its own controls (a guided exercise, a media player). Escape
 * still closes it, focus stays inside while it is open, and `title` names it for screen readers.
 */
export function FullScreenOverlay({ open, onOpenChange, title, children }: FullScreenOverlayProps) {
  const restoreFocus = useRestoreFocus(open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        {/* Invisible, but it is what makes the page behind stop scrolling. */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={restoreFocus}
          className="fixed inset-0 z-50 h-dvh w-screen max-w-full overflow-auto bg-ds-surface text-ds-ink"
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
