import type { ReactNode } from "react";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cx } from "../lib/cx";

export interface OverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Buttons, right-aligned. Put the primary action last. */
  footer?: ReactNode;
}

const SCRIM =
  "fixed inset-0 z-40 bg-ds-ink opacity-40 data-[state=open]:animate-in data-[state=closed]:animate-out";
const CLOSE =
  "absolute right-ds-3 top-ds-3 rounded-ds-sm p-ds-1 text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent";

function Shell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  panel,
}: OverlayProps & { panel: string }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={SCRIM} />
        <DialogPrimitive.Content
          className={cx(
            "fixed z-50 flex flex-col border border-ds-line bg-ds-surface text-ds-ink shadow-ds-float",
            panel,
          )}
        >
          <div className="flex flex-col gap-ds-1 border-b border-ds-line p-ds-5 pr-ds-10">
            <DialogPrimitive.Title className="ds-type-h3">{title}</DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="ds-type-body-compact text-ds-muted">
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
          </div>
          <div className="flex-1 overflow-auto p-ds-5">{children}</div>
          {footer && (
            <div className="flex justify-end gap-ds-2 border-t border-ds-line p-ds-4">{footer}</div>
          )}
          <DialogPrimitive.Close aria-label="Close" className={CLOSE}>
            <X aria-hidden className="h-4 w-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Centred dialog: for confirmations and short decisions that need an answer now. */
export function Dialog(props: OverlayProps) {
  return (
    <Shell
      {...props}
      panel="left-1/2 top-1/2 max-h-[85vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-ds-card"
    />
  );
}

/** Right-hand panel: for editing something while keeping the page behind it in view. */
export function SidePanel(props: OverlayProps) {
  return <Shell {...props} panel="inset-y-0 right-0 w-full max-w-xl" />;
}
